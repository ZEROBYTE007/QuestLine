-- AWS Amplify baseline. Auth subjects are text. Map, task and receipt IDs remain UUIDs.
-- Preserve the B02–B05 grant boundaries and player-specific state. Change via later migrations.

-- 20261217000100_beta_admission.sql
-- The API exposes public only. Application roles cannot change the decision log.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;
grant usage on schema private to authenticated;

create table private.beta_admission_events (
  id bigint generated always as identity primary key,
  user_id text not null references auth."user"(id) on delete cascade,
  approved boolean not null,
  reason text not null check (length(btrim(reason)) between 1 and 200),
  decided_by name not null default session_user,
  decided_at timestamptz not null default clock_timestamp()
);
create index beta_admission_latest on private.beta_admission_events (user_id, id desc);
alter table private.beta_admission_events enable row level security;
revoke all on private.beta_admission_events from public, anon, authenticated, service_role;
revoke all on sequence private.beta_admission_events_id_seq from public, anon, authenticated, service_role;

-- Only the current subject's latest decision. Never trust user metadata or a cached JWT approval.
create function private.is_admitted() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select e.approved
    from private.beta_admission_events as e
    join auth."user" as u on u.id = e.user_id
    where e.user_id = (select auth.uid()) and u."emailVerified" is true
    order by e.id desc limit 1
  ), false);
$$;
revoke all on function private.is_admitted() from public, anon, authenticated, service_role;
grant execute on function private.is_admitted() to authenticated;

-- 20261217000200_player_profiles.sql
create table public.profiles (
  user_id text primary key references auth."user"(id) on delete cascade,
  handle text not null unique default ('player_' || left(replace(gen_random_uuid()::text, '-', ''), 12))
    check (handle collate "C" ~ '^[a-z0-9_]{3,24}$'),
  player_code text not null unique default ('Q' || upper(left(replace(gen_random_uuid()::text, '-', ''), 9)))
    check (player_code collate "C" ~ '^Q[0-9A-F]{9}$'),
  display_name text not null default 'Player' check (length(display_name) between 1 and 32 and btrim(display_name) <> ''),
  avatar_key text,
  cat_style jsonb not null default '{"coat":"Tuxedo","collar":"No collar","accessory":"None","effect":"No effect"}'
    check (jsonb_typeof(cat_style) = 'object')
);

create table public.preferences (
  user_id text primary key references public.profiles(user_id) on delete cascade,
  timezone text not null default 'Asia/Kolkata',
  goal integer not null default 250 check (goal in (100, 250, 400)),
  visibility text not null default 'Private' check (visibility in ('Private', 'Friends', 'Public')),
  allow_invites boolean not null default false,
  show_presence boolean not null default false,
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 4096)
);

alter table public.profiles enable row level security;
alter table public.preferences enable row level security;
revoke all on public.profiles, public.preferences from public, anon, authenticated, service_role;

-- Keep IDs, avatar storage, paid cosmetics and the day boundary under server control.
grant select on public.profiles, public.preferences to authenticated;
grant update (handle, display_name) on public.profiles to authenticated;
grant update (goal, visibility, allow_invites, show_presence, settings) on public.preferences to authenticated;

create policy profile_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy profile_edit on public.profiles for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()))
  with check (user_id = (select auth.uid()) and (select private.is_admitted()));

create policy preferences_read on public.preferences for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy preferences_edit on public.preferences for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()))
  with check (user_id = (select auth.uid()) and (select private.is_admitted()));

-- Administrator SQL only. Serialize decisions for each subject and provision atomically.
create function private.set_beta_admission(p_user_id text, p_approved boolean, p_reason text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id, 0));
  perform 1 from auth."user"
    where id = p_user_id and (not p_approved or "emailVerified" is true);
  if not found then
    raise exception 'An existing, active, non-anonymous account is required for approval'
      using errcode = '22023';
  end if;

  insert into private.beta_admission_events (user_id, approved, reason)
  values (p_user_id, p_approved, btrim(p_reason));

  if p_approved then
    insert into public.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing;
    insert into public.preferences (user_id) values (p_user_id) on conflict (user_id) do nothing;
  end if;
end;
$$;
revoke all on function private.set_beta_admission(text, boolean, text) from public, anon, authenticated, service_role;

-- 20261217000300_roadmaps_and_progress.sql
-- B03 · One shared copy of each roadmap's content and one private progress copy per player.
-- Content: roadmaps, roadmap_members, nodes, node_steps, edges. Clients read it through
-- RLS and change it only through create_map and save_graph, which check the revision.
-- Progress: map_progress, task_progress, item_checks, task_plans. Each row belongs to one
-- player. Completion and XP stay server-only until B04 adds the atomic reward functions.
--
-- Stable error messages: SIGN_IN_REQUIRED, FORBIDDEN, NOT_FOUND, STALE_VERSION,
-- REQUEST_CONFLICT, MAP_EXISTS, MAP_LIMIT, INVALID_REQUEST, INVALID_GRAPH, INVALID_EDGE and
-- IDENTITY_CHANGED. PostgREST turns the PTxxx SQLSTATE into the matching HTTP status.

-- Validation helpers. Internal only: no application role may call them directly.
create function private.fail(p_code text, p_status text default 'PT422') returns void
language plpgsql set search_path = ''
as $$
begin
  raise exception using message = p_code, errcode = p_status;
end;
$$;

create function private.jtext(p_value jsonb, p_max integer, p_required boolean default false)
returns text language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    if p_required then perform private.fail('INVALID_GRAPH'); end if;
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'string' or length(p_value #>> '{}') > p_max then
    perform private.fail('INVALID_GRAPH');
  end if;
  return p_value #>> '{}';
end;
$$;

create function private.jbool(p_value jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return false; end if;
  if jsonb_typeof(p_value) <> 'boolean' then perform private.fail('INVALID_GRAPH'); end if;
  return p_value::boolean;
end;
$$;

create function private.jint(p_value jsonb, p_min integer, p_max integer) returns integer
language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^-?[0-9]{1,9}$'
    or (p_value #>> '{}')::integer not between p_min and p_max then
    perform private.fail('INVALID_GRAPH');
  end if;
  return (p_value #>> '{}')::integer;
end;
$$;

-- Lowercase canonical UUIDs only. Local IDs come from createId; legacy IDs are remapped by B06.
create function private.juuid(p_value jsonb, p_code text default 'INVALID_GRAPH') returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  if jsonb_typeof(p_value) <> 'string' or (p_value #>> '{}') collate "C"
    !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform private.fail(p_code);
  end if;
  return lower(p_value #>> '{}')::uuid;
end;
$$;

-- Keep exactly the x and y coordinates the editor uses.
create function private.jpoint(p_value jsonb, p_required boolean) returns jsonb
language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    if p_required then perform private.fail('INVALID_GRAPH'); end if;
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'object' or jsonb_typeof(p_value -> 'x') is distinct from 'number'
    or jsonb_typeof(p_value -> 'y') is distinct from 'number'
    or abs((p_value ->> 'x')::numeric) > 1000000 or abs((p_value ->> 'y')::numeric) > 1000000 then
    perform private.fail('INVALID_GRAPH');
  end if;
  return jsonb_build_object('x', p_value -> 'x', 'y', p_value -> 'y');
end;
$$;

create function private.is_link(p_value text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_value collate "C" ~* '^https?://[^[:space:]]+$' and length(p_value) <= 2000
$$;

create function private.jurl(p_value jsonb) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_text text := private.jtext(p_value, 2000);
begin
  if v_text is null or v_text = '' then return null; end if;
  if not private.is_link(v_text) then perform private.fail('INVALID_GRAPH'); end if;
  return v_text;
end;
$$;

create function private.jurls(p_value jsonb) returns text[]
language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return '{}'; end if;
  if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 100 then
    perform private.fail('INVALID_GRAPH');
  end if;
  -- Blank lines from the editor's one-link-per-line field are dropped, as on the device.
  return coalesce(array(
    select l.link from (
      select private.jurl(e.value) as link, e.ord
      from jsonb_array_elements(p_value) with ordinality as e(value, ord)) as l
    where l.link is not null order by l.ord
  ), '{}');
end;
$$;

create function private.jdate(p_value jsonb) returns date
language plpgsql immutable set search_path = ''
as $$
declare
  v_text text := private.jtext(p_value, 10);
begin
  if v_text is null or v_text = '' then return null; end if;
  if v_text collate "C" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then perform private.fail('INVALID_GRAPH'); end if;
  return v_text::date;
end;
$$;

create function private.links_valid(p_links text[]) returns boolean
language sql immutable set search_path = ''
as $$
  select cardinality(p_links) <= 100 and not exists (
    select from unnest(p_links) as l(link) where l.link is null or not private.is_link(l.link)
  )
$$;

create function private.is_point(p_value jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_value) = 'object' and jsonb_typeof(p_value -> 'x') = 'number'
    and jsonb_typeof(p_value -> 'y') = 'number' and (select count(*) from jsonb_object_keys(p_value)) = 2
$$;

-- Content. The map ID, node IDs and step IDs are the client's stable IDs.
create table public.roadmaps (
  id uuid primary key,
  owner_id text not null references public.profiles(user_id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 2000),
  category text not null check (category in ('Tech', 'Fitness', 'Academics', 'Creative')),
  level text not null default 'Beginner' check (length(level) <= 100),
  hours integer not null default 5 check (hours between 1 and 30),
  days integer not null default 90 check (days between 1 and 365),
  revision bigint not null default 1 check (revision >= 1),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index roadmaps_owner on public.roadmaps (owner_id);

-- The owner is roadmaps.owner_id. This table lists everyone else who may read the map.
-- Invites and squads (B07) will add rows. For now only the administrator function can.
create table public.roadmap_members (
  map_id uuid not null references public.roadmaps(id) on delete cascade,
  user_id text not null references public.profiles(user_id) on delete cascade,
  role text not null check (role in ('editor', 'player')),
  joined_at timestamptz not null default clock_timestamp(),
  primary key (map_id, user_id)
);
create index roadmap_members_user on public.roadmap_members (user_id);

-- Retired rows stay so that awards and progress keep a valid target. Saving the same ID
-- again restores them, which is how Studio undo brings back a deleted node.
create table public.nodes (
  id uuid primary key,
  map_id uuid not null references public.roadmaps(id) on delete cascade,
  kind text not null check (kind in ('Phase', 'Quest', 'Boss')),
  ordinal integer not null check (ordinal >= 0),
  title text not null check (length(btrim(title)) between 1 and 2000),
  prompt text not null default '' check (length(prompt) <= 8000),
  xp integer not null check (xp between 0 and 500),
  level text check (length(level) <= 100),
  resource text check (private.is_link(resource)),
  resources text[] not null default '{}' check (private.links_valid(resources)),
  optional boolean not null default false,
  challenge boolean not null default false check (not challenge or kind = 'Quest'),
  proof_type text check (proof_type in ('any', 'image', 'link', 'text')),
  position jsonb not null check (private.is_point(position)),
  mobile jsonb check (mobile is null or private.is_point(mobile)),
  retired_at timestamptz,
  unique (map_id, id)
);

-- A phase's steps are playable tasks that earn XP. A quest's or boss's steps are
-- checklist items that never earn XP on their own. The parent's kind never changes.
create table public.node_steps (
  id uuid primary key,
  map_id uuid not null,
  node_id uuid not null,
  ordinal integer not null check (ordinal >= 0),
  title text not null check (length(title) <= 2000),
  retired_at timestamptz,
  foreign key (map_id, node_id) references public.nodes(map_id, id) on delete cascade,
  unique (map_id, id)
);
create index node_steps_node on public.node_steps (node_id, ordinal);

-- The endpoint pair is the identity. Both endpoints must belong to the same map.
create table public.edges (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.roadmaps(id) on delete cascade,
  source_id uuid not null,
  target_id uuid not null,
  source_handle text check (length(source_handle) <= 64),
  target_handle text check (length(target_handle) <= 64),
  ordinal integer not null check (ordinal >= 0),
  check (source_id <> target_id),
  unique (map_id, source_id, target_id),
  foreign key (map_id, source_id) references public.nodes(map_id, id) on delete cascade,
  foreign key (map_id, target_id) references public.nodes(map_id, id) on delete cascade
);
create index edges_target on public.edges (map_id, target_id);

-- Progress. One row per player and map; the cat position is the current node.
create table public.map_progress (
  user_id text not null references public.profiles(user_id) on delete cascade,
  map_id uuid not null references public.roadmaps(id) on delete cascade,
  current_node_id uuid,
  paused boolean not null default false,
  started_on date,
  archived_at timestamptz,
  reference text check (private.is_link(reference)),
  imported boolean not null default false,
  pdf_name text check (length(pdf_name) <= 300),
  version bigint not null default 1 check (version >= 1),
  primary key (user_id, map_id),
  foreign key (map_id, current_node_id) references public.nodes(map_id, id) on delete set null (current_node_id)
);
create index map_progress_map on public.map_progress (map_id);

-- Completion of quests, bosses and phase steps. Written only by server functions (B04).
create table public.task_progress (
  user_id text not null,
  map_id uuid not null,
  task_id uuid not null,
  done boolean not null default false,
  completed_at timestamptz,
  version bigint not null default 1 check (version >= 1),
  primary key (user_id, task_id),
  check (done = (completed_at is not null)),
  foreign key (user_id, map_id) references public.map_progress(user_id, map_id) on delete cascade
);
create index task_progress_map on public.task_progress (user_id, map_id);

-- Checklist ticks on quests and bosses. They earn nothing, so players write them directly.
create table public.item_checks (
  user_id text not null default auth.uid(),
  map_id uuid not null,
  item_id uuid not null,
  checked boolean not null,
  primary key (user_id, item_id),
  foreign key (user_id, map_id) references public.map_progress(user_id, map_id) on delete cascade,
  foreign key (map_id, item_id) references public.node_steps(map_id, id) on delete cascade
);
create index item_checks_map on public.item_checks (user_id, map_id);

-- Private deadlines, notes and PDF source excerpts for a node or a phase step.
-- A missing due date means unscheduled. The client converts dates to local day offsets.
create table public.task_plans (
  user_id text not null default auth.uid(),
  map_id uuid not null,
  target_id uuid not null,
  due_on date,
  notes text check (length(notes) <= 8000),
  source jsonb check (source is null or (jsonb_typeof(source) = 'object' and octet_length(source::text) <= 8192)),
  primary key (user_id, target_id),
  foreign key (user_id, map_id) references public.map_progress(user_id, map_id) on delete cascade
);
create index task_plans_map on public.task_plans (user_id, map_id);

-- A progress row must point at a live, playable item of the same map.
create function private.check_task_target() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
      select from public.nodes as n
      where n.id = new.task_id and n.map_id = new.map_id and n.kind in ('Quest', 'Boss') and n.retired_at is null)
    and not exists (
      select from public.node_steps as s join public.nodes as n on n.id = s.node_id
      where s.id = new.task_id and s.map_id = new.map_id and n.kind = 'Phase'
        and s.retired_at is null and n.retired_at is null) then
    raise exception 'Not a playable task of this roadmap' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger task_progress_target before insert or update of task_id, map_id on public.task_progress
  for each row execute function private.check_task_target();

create function private.check_item_target() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
      select from public.node_steps as s join public.nodes as n on n.id = s.node_id
      where s.id = new.item_id and s.map_id = new.map_id and n.kind <> 'Phase'
        and s.retired_at is null and n.retired_at is null) then
    raise exception 'Not a checklist item of this roadmap' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger item_checks_target before insert or update of item_id, map_id on public.item_checks
  for each row execute function private.check_item_target();

create function private.check_plan_target() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
      select from public.nodes as n
      where n.id = new.target_id and n.map_id = new.map_id and n.retired_at is null)
    and not exists (
      select from public.node_steps as s
      where s.id = new.target_id and s.map_id = new.map_id and s.retired_at is null) then
    raise exception 'Not an item of this roadmap' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger task_plans_target before insert or update of target_id, map_id on public.task_plans
  for each row execute function private.check_plan_target();

-- The caller's role on a map: owner, editor, player or null. Admission is checked first,
-- so a revoked account loses every role without its rows being deleted.
create function private.map_role(p_map_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when not private.is_admitted() then null
    when exists (select from public.roadmaps as r where r.id = p_map_id and r.owner_id = (select auth.uid())) then 'owner'
    else (select m.role from public.roadmap_members as m where m.map_id = p_map_id and m.user_id = (select auth.uid()))
  end
$$;

create function private.require_admitted() returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
begin
  if v_uid is null then perform private.fail('SIGN_IN_REQUIRED', 'PT401'); end if;
  if not private.is_admitted() then perform private.fail('FORBIDDEN', 'PT403'); end if;
  return v_uid;
end;
$$;

-- Request receipts. A retry with the same ID and input returns the first result. The same ID
-- with different input is a conflict. Concurrent duplicates wait on the primary key.
create table private.commands (
  user_id text not null references auth."user"(id) on delete cascade,
  request_id uuid not null,
  payload_hash text not null,
  result jsonb,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, request_id)
);
alter table private.commands enable row level security;

create function private.claim_command(p_request_id uuid, p_name text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash text := encode(sha256(convert_to(jsonb_build_array(p_name, p_payload)::text, 'UTF8')), 'hex');
  v_row private.commands;
begin
  if p_request_id is null then perform private.fail('INVALID_REQUEST'); end if;
  insert into private.commands (user_id, request_id, payload_hash)
  values ((select auth.uid()), p_request_id, v_hash)
  on conflict (user_id, request_id) do nothing;
  if found then return null; end if;
  select * into v_row from private.commands as c
  where c.user_id = (select auth.uid()) and c.request_id = p_request_id;
  if v_row.payload_hash <> v_hash or v_row.result is null then
    perform private.fail('REQUEST_CONFLICT', 'PT409');
  end if;
  return v_row.result;
end;
$$;

create function private.finish_command(p_request_id uuid, p_result jsonb) returns jsonb
language sql security definer set search_path = ''
as $$
  update private.commands set result = p_result
  where user_id = (select auth.uid()) and request_id = p_request_id
  returning result
$$;

-- Validate a whole draft, then replace the map's content in one statement group.
-- Nodes and steps missing from the draft are retired, not deleted.
create function private.apply_graph(p_map_id uuid, p_graph jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_nodes jsonb := p_graph -> 'nodes';
  v_edges jsonb := coalesce(p_graph -> 'edges', '[]'::jsonb);
  v_edge_ids jsonb;
begin
  if jsonb_typeof(p_graph) is distinct from 'object' or jsonb_typeof(v_nodes) is distinct from 'array'
    or jsonb_typeof(v_edges) <> 'array' or octet_length(p_graph::text) > 6000000
    or jsonb_array_length(v_nodes) not between 1 and 300 or jsonb_array_length(v_edges) > 900
    or private.juuid(p_graph -> 'id') is distinct from p_map_id then
    perform private.fail('INVALID_GRAPH');
  end if;

  drop table if exists pg_temp.ql_nodes, pg_temp.ql_steps, pg_temp.ql_edges;
  create temp table ql_nodes on commit drop as
  select (e.ord - 1)::integer as ordinal,
    private.juuid(e.value -> 'id') as id,
    private.jtext(e.value -> 'kind', 10, true) as kind,
    private.jtext(e.value -> 'title', 2000, true) as title,
    coalesce(private.jtext(e.value -> 'prompt', 8000), '') as prompt,
    private.jint(e.value -> 'xp', 0, 500) as xp,
    private.jtext(e.value -> 'level', 100) as level,
    private.jurl(e.value -> 'resource') as resource,
    private.jurls(e.value -> 'resources') as resources,
    private.jbool(e.value -> 'optional') as optional,
    private.jbool(e.value -> 'challenge') as challenge,
    private.jtext(e.value -> 'proofType', 10) as proof_type,
    private.jpoint(e.value -> 'position', true) as position,
    private.jpoint(e.value -> 'mobile', false) as mobile,
    coalesce(e.value -> 'steps', '[]'::jsonb) as steps
  from jsonb_array_elements(v_nodes) with ordinality as e(value, ord);

  if exists (
    select from pg_temp.ql_nodes
    where id is null or xp is null or kind not in ('Phase', 'Quest', 'Boss') or btrim(title) = ''
      or jsonb_typeof(steps) <> 'array' or (challenge and kind <> 'Quest')
      or (proof_type is not null and proof_type not in ('any', 'image', 'link', 'text'))) then
    perform private.fail('INVALID_GRAPH');
  end if;

  create temp table ql_steps on commit drop as
  select n.id as node_id, (s.ord - 1)::integer as ordinal,
    private.juuid(s.value -> 'id') as id,
    private.jtext(s.value -> 'title', 2000, true) as title
  from pg_temp.ql_nodes as n
  cross join lateral jsonb_array_elements(n.steps) with ordinality as s(value, ord);

  create temp table ql_edges on commit drop as
  select (e.ord - 1)::integer as ordinal, e.value -> 'id' as client_id,
    private.juuid(e.value -> 'source', 'INVALID_EDGE') as source_id,
    private.juuid(e.value -> 'target', 'INVALID_EDGE') as target_id,
    private.jtext(e.value -> 'sourceHandle', 64) as source_handle,
    private.jtext(e.value -> 'targetHandle', 64) as target_handle
  from jsonb_array_elements(v_edges) with ordinality as e(value, ord);

  -- Unique IDs across nodes and steps, and the step limits used by the PDF importer.
  if exists (select from pg_temp.ql_steps where id is null)
    or (select count(*) from pg_temp.ql_steps) > 10000
    or exists (select from pg_temp.ql_steps group by node_id having count(*) > 5500)
    or exists (
      select from (select id from pg_temp.ql_nodes union all select id from pg_temp.ql_steps) as a
      group by a.id having count(*) > 1) then
    perform private.fail('INVALID_GRAPH');
  end if;

  -- An ID keeps its map, its kind and, for a step, its parent for life, even when retired.
  if exists (select from pg_temp.ql_nodes as d join public.nodes as n on n.id = d.id
             where n.map_id <> p_map_id or n.kind <> d.kind)
    or exists (select from pg_temp.ql_steps as d join public.node_steps as s on s.id = d.id
               where s.map_id <> p_map_id or s.node_id <> d.node_id)
    or exists (select from pg_temp.ql_nodes as d join public.node_steps as s on s.id = d.id)
    or exists (select from pg_temp.ql_steps as d join public.nodes as n on n.id = d.id)
    or exists (select from public.roadmaps as r
               where r.id in (select id from pg_temp.ql_nodes union all select id from pg_temp.ql_steps)) then
    perform private.fail('IDENTITY_CHANGED');
  end if;

  if exists (
      select from pg_temp.ql_edges as e
      where e.source_id is null or e.target_id is null or e.source_id = e.target_id
        or not exists (select from pg_temp.ql_nodes as n where n.id = e.source_id)
        or not exists (select from pg_temp.ql_nodes as n where n.id = e.target_id))
    or exists (select from pg_temp.ql_edges group by source_id, target_id having count(*) > 1) then
    perform private.fail('INVALID_EDGE');
  end if;

  update public.nodes set retired_at = clock_timestamp()
  where map_id = p_map_id and retired_at is null and id not in (select id from pg_temp.ql_nodes);
  insert into public.nodes (id, map_id, kind, ordinal, title, prompt, xp, level, resource, resources,
    optional, challenge, proof_type, position, mobile)
  select id, p_map_id, kind, ordinal, title, prompt, xp, level, resource, resources,
    optional, challenge, proof_type, position, mobile
  from pg_temp.ql_nodes
  on conflict (id) do update set ordinal = excluded.ordinal, title = excluded.title,
    prompt = excluded.prompt, xp = excluded.xp, level = excluded.level, resource = excluded.resource,
    resources = excluded.resources, optional = excluded.optional, challenge = excluded.challenge,
    proof_type = excluded.proof_type, position = excluded.position, mobile = excluded.mobile,
    retired_at = null;

  update public.node_steps set retired_at = clock_timestamp()
  where map_id = p_map_id and retired_at is null and id not in (select id from pg_temp.ql_steps);
  insert into public.node_steps (id, map_id, node_id, ordinal, title)
  select id, p_map_id, node_id, ordinal, title from pg_temp.ql_steps
  on conflict (id) do update set ordinal = excluded.ordinal, title = excluded.title, retired_at = null;

  delete from public.edges as e
  where e.map_id = p_map_id and not exists (
    select from pg_temp.ql_edges as d where d.source_id = e.source_id and d.target_id = e.target_id);
  insert into public.edges (map_id, source_id, target_id, source_handle, target_handle, ordinal)
  select p_map_id, source_id, target_id, source_handle, target_handle, ordinal from pg_temp.ql_edges
  on conflict (map_id, source_id, target_id) do update set source_handle = excluded.source_handle,
    target_handle = excluded.target_handle, ordinal = excluded.ordinal;

  -- Client edge IDs are not stable across devices. Report the server ID for each one.
  select coalesce(jsonb_object_agg(d.client_id #>> '{}', e.id), '{}'::jsonb) into v_edge_ids
  from pg_temp.ql_edges as d
  join public.edges as e on e.map_id = p_map_id and e.source_id = d.source_id and e.target_id = d.target_id
  where jsonb_typeof(d.client_id) = 'string';

  -- Move any cat standing on a retired node to the first live phase or boss.
  update public.map_progress as p set current_node_id = (
    select n.id from public.nodes as n where n.map_id = p_map_id and n.retired_at is null
    order by (n.kind = 'Quest'), n.ordinal limit 1)
  where p.map_id = p_map_id and (p.current_node_id is null or exists (
    select from public.nodes as n where n.id = p.current_node_id and n.retired_at is not null));

  return v_edge_ids;
end;
$$;

-- Create a roadmap owned by the caller from a B01 graph and the caller's private map state.
create function public.create_map(p_graph jsonb, p_state jsonb, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_map_id uuid := private.juuid(p_graph -> 'id');
  v_current uuid;
  v_edge_ids jsonb;
  v_result jsonb;
begin
  if v_map_id is null then perform private.fail('INVALID_GRAPH'); end if;
  v_result := private.claim_command(p_request_id, 'create_map', jsonb_build_array(p_graph, p_state));
  if v_result is not null then
    if private.map_role(v_map_id) is null then perform private.fail('NOT_FOUND', 'PT404'); end if;
    return v_result;
  end if;
  if (select count(*) from public.roadmaps as r where r.owner_id = v_uid) >= 200 then
    perform private.fail('MAP_LIMIT');
  end if;
  if exists (select from public.roadmaps as r where r.id = v_map_id)
    or exists (select from public.nodes as n where n.id = v_map_id)
    or exists (select from public.node_steps as s where s.id = v_map_id) then
    perform private.fail('MAP_EXISTS', 'PT409');
  end if;
  begin
    insert into public.roadmaps (id, owner_id, title, category, level, hours, days)
    values (v_map_id, v_uid, private.jtext(p_graph -> 'title', 2000, true),
      private.jtext(p_graph -> 'category', 20, true),
      coalesce(private.jtext(p_graph -> 'level', 100), 'Beginner'),
      coalesce(private.jint(p_graph -> 'hours', 1, 30), 5),
      coalesce(private.jint(p_graph -> 'days', 1, 365), 90));
    v_edge_ids := private.apply_graph(v_map_id, p_graph);
    v_current := private.juuid(p_state -> 'current');
    insert into public.map_progress (user_id, map_id, current_node_id, paused, started_on,
      reference, imported, pdf_name)
    values (v_uid, v_map_id, coalesce(
        (select n.id from public.nodes as n where n.map_id = v_map_id and n.id = v_current),
        (select n.id from public.nodes as n where n.map_id = v_map_id order by (n.kind = 'Quest'), n.ordinal limit 1)),
      private.jbool(p_state -> 'paused'), private.jdate(p_state -> 'start'), private.jurl(p_state -> 'reference'),
      private.jbool(p_state -> 'imported'), private.jtext(p_state -> 'pdfName', 300));
  exception when data_exception or integrity_constraint_violation then
    perform private.fail('INVALID_GRAPH');
  end;
  v_result := jsonb_build_object('mapId', v_map_id, 'revision', 1, 'edgeIds', v_edge_ids);
  return private.finish_command(p_request_id, v_result);
end;
$$;

-- Save a whole graph against the revision the editor last read. Owners and editors only.
create function public.save_graph(p_map_id uuid, p_expected_revision bigint, p_graph jsonb, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_role text := private.map_role(p_map_id);
  v_revision bigint;
  v_edge_ids jsonb;
  v_result jsonb;
begin
  if v_role is null then perform private.fail('NOT_FOUND', 'PT404'); end if;
  if v_role not in ('owner', 'editor') then perform private.fail('FORBIDDEN', 'PT403'); end if;
  -- Serialize editors of one map. The receipt check comes first so a retry is not stale.
  select r.revision into v_revision from public.roadmaps as r where r.id = p_map_id for update;
  v_result := private.claim_command(p_request_id, 'save_graph',
    jsonb_build_array(p_map_id, p_expected_revision, p_graph));
  if v_result is not null then return v_result; end if;
  if p_expected_revision is distinct from v_revision then
    perform private.fail('STALE_VERSION', 'PT409');
  end if;
  begin
    v_edge_ids := private.apply_graph(p_map_id, p_graph);
    update public.roadmaps set title = private.jtext(p_graph -> 'title', 2000, true),
      category = private.jtext(p_graph -> 'category', 20, true),
      level = coalesce(private.jtext(p_graph -> 'level', 100), 'Beginner'),
      hours = coalesce(private.jint(p_graph -> 'hours', 1, 30), 5),
      days = coalesce(private.jint(p_graph -> 'days', 1, 365), 90),
      revision = v_revision + 1, updated_at = clock_timestamp()
    where id = p_map_id;
  exception when data_exception or integrity_constraint_violation then
    perform private.fail('INVALID_GRAPH');
  end;
  v_result := jsonb_build_object('mapId', p_map_id, 'revision', v_revision + 1, 'edgeIds', v_edge_ids);
  return private.finish_command(p_request_id, v_result);
end;
$$;

-- The B01 MapSnapshot shape: shared graph plus the caller's own progress. Runs as the
-- caller, so row-level security decides what is visible. Retired content is excluded.
create function public.get_map(p_map_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_map public.roadmaps;
  v_state public.map_progress;
  v_current uuid;
begin
  if v_uid is null then raise exception using message = 'SIGN_IN_REQUIRED', errcode = 'PT401'; end if;
  if not private.is_admitted() then raise exception using message = 'FORBIDDEN', errcode = 'PT403'; end if;
  select * into v_map from public.roadmaps as r where r.id = p_map_id;
  if not found then raise exception using message = 'NOT_FOUND', errcode = 'PT404'; end if;
  select * into v_state from public.map_progress as p where p.user_id = v_uid and p.map_id = p_map_id;
  select n.id into v_current from public.nodes as n where n.map_id = p_map_id
  order by (n.id is distinct from v_state.current_node_id), (n.kind = 'Quest'), n.ordinal limit 1;

  return jsonb_build_object(
    'graph', jsonb_build_object(
      'id', v_map.id, 'title', v_map.title, 'category', v_map.category, 'level', v_map.level,
      'hours', v_map.hours, 'days', v_map.days, 'revision', v_map.revision,
      'nodes', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id', n.id, 'kind', n.kind, 'title', n.title, 'position', n.position, 'mobile', n.mobile,
            'xp', n.xp, 'prompt', n.prompt, 'level', n.level, 'resource', n.resource, 'proofType', n.proof_type))
          || jsonb_build_object('resources', to_jsonb(n.resources), 'optional', n.optional,
            'challenge', n.challenge, 'steps', coalesce((
              select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) order by s.ordinal)
              from public.node_steps as s where s.node_id = n.id), '[]'::jsonb))
          order by n.ordinal)
        from public.nodes as n where n.map_id = p_map_id), '[]'::jsonb),
      'edges', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id', e.id, 'source', e.source_id, 'target', e.target_id,
            'sourceHandle', e.source_handle, 'targetHandle', e.target_handle)) order by e.ordinal)
        from public.edges as e where e.map_id = p_map_id), '[]'::jsonb)),
    'progress', jsonb_build_object(
      'playerId', v_uid, 'mapId', p_map_id,
      'state', jsonb_strip_nulls(jsonb_build_object(
        'current', v_current, 'paused', coalesce(v_state.paused, false),
        'start', to_char(v_state.started_on, 'YYYY-MM-DD'),
        'archivedAt', (extract(epoch from v_state.archived_at) * 1000)::bigint,
        'reference', v_state.reference, 'imported', coalesce(v_state.imported, false),
        'pdfName', v_state.pdf_name)),
      'nodes', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id', n.id, 'done', coalesce(t.done, false), 'notes', p.notes, 'source', p.source,
            'dueOn', to_char(p.due_on, 'YYYY-MM-DD'), 'unscheduled', p.due_on is null))
          || jsonb_build_object('steps', coalesce((
              select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                  'id', s.id,
                  'checked', case when n.kind = 'Phase' then coalesce(st.done, false) else coalesce(c.checked, false) end,
                  'dueOn', to_char(sp.due_on, 'YYYY-MM-DD'))) order by s.ordinal)
              from public.node_steps as s
              left join public.task_progress as st on st.user_id = v_uid and st.task_id = s.id
              left join public.item_checks as c on c.user_id = v_uid and c.item_id = s.id
              left join public.task_plans as sp on sp.user_id = v_uid and sp.target_id = s.id
              where s.node_id = n.id), '[]'::jsonb))
          order by n.ordinal)
        from public.nodes as n
        left join public.task_progress as t on t.user_id = v_uid and t.task_id = n.id
        left join public.task_plans as p on p.user_id = v_uid and p.target_id = n.id
        where n.map_id = p_map_id), '[]'::jsonb)));
end;
$$;

-- Administrator SQL only until invites and squads arrive in B07. The member starts on the
-- first live phase with no copied progress. Only the layout hint 'imported' is shared.
create function private.add_map_member(p_map_id uuid, p_user_id text, p_role text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if exists (select from public.roadmaps as r where r.id = p_map_id and r.owner_id = p_user_id) then
    raise exception 'The owner already has access' using errcode = '22023';
  end if;
  insert into public.roadmap_members (map_id, user_id, role) values (p_map_id, p_user_id, p_role)
  on conflict (map_id, user_id) do update set role = excluded.role;
  insert into public.map_progress (user_id, map_id, current_node_id, imported)
  values (p_user_id, p_map_id,
    (select n.id from public.nodes as n where n.map_id = p_map_id and n.retired_at is null
     order by (n.kind = 'Quest'), n.ordinal limit 1),
    coalesce((select p.imported from public.map_progress as p join public.roadmaps as r
              on r.id = p.map_id and r.owner_id = p.user_id where p.map_id = p_map_id), false))
  on conflict (user_id, map_id) do nothing;
end;
$$;

-- Deny by default, then grant only what each table needs.
alter table public.roadmaps enable row level security;
alter table public.roadmap_members enable row level security;
alter table public.nodes enable row level security;
alter table public.node_steps enable row level security;
alter table public.edges enable row level security;
alter table public.map_progress enable row level security;
alter table public.task_progress enable row level security;
alter table public.item_checks enable row level security;
alter table public.task_plans enable row level security;

revoke all on public.roadmaps, public.roadmap_members, public.nodes, public.node_steps, public.edges,
  public.map_progress, public.task_progress, public.item_checks, public.task_plans, private.commands
  from public, anon, authenticated, service_role;

grant select on public.roadmaps, public.roadmap_members, public.nodes, public.node_steps, public.edges,
  public.map_progress, public.task_progress, public.item_checks, public.task_plans to authenticated;
grant update (paused, started_on, archived_at) on public.map_progress to authenticated;
grant insert (map_id, item_id, checked), update (checked), delete on public.item_checks to authenticated;
grant insert (map_id, target_id, due_on, notes, source), update (due_on, notes, source), delete
  on public.task_plans to authenticated;

create policy roadmap_read on public.roadmaps for select to authenticated
  using (private.map_role(id) is not null);
create policy member_read on public.roadmap_members for select to authenticated
  using ((user_id = (select auth.uid()) and (select private.is_admitted()))
    or private.map_role(map_id) = 'owner');
create policy node_read on public.nodes for select to authenticated
  using (retired_at is null and private.map_role(map_id) is not null);
create policy step_read on public.node_steps for select to authenticated
  using (retired_at is null and private.map_role(map_id) is not null);
create policy edge_read on public.edges for select to authenticated
  using (private.map_role(map_id) is not null);

create policy progress_read on public.map_progress for select to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy progress_edit on public.map_progress for update to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null)
  with check (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy task_read on public.task_progress for select to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null);

create policy check_read on public.item_checks for select to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy check_add on public.item_checks for insert to authenticated
  with check (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy check_edit on public.item_checks for update to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null)
  with check (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy check_remove on public.item_checks for delete to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null);

create policy plan_read on public.task_plans for select to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy plan_add on public.task_plans for insert to authenticated
  with check (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy plan_edit on public.task_plans for update to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null)
  with check (user_id = (select auth.uid()) and private.map_role(map_id) is not null);
create policy plan_remove on public.task_plans for delete to authenticated
  using (user_id = (select auth.uid()) and private.map_role(map_id) is not null);

revoke all on function private.fail(text, text), private.jtext(jsonb, integer, boolean),
  private.jbool(jsonb), private.jint(jsonb, integer, integer), private.juuid(jsonb, text),
  private.jpoint(jsonb, boolean), private.is_link(text), private.jurl(jsonb), private.jurls(jsonb),
  private.jdate(jsonb), private.links_valid(text[]), private.is_point(jsonb),
  private.check_task_target(), private.check_item_target(), private.check_plan_target(),
  private.map_role(uuid), private.require_admitted(), private.claim_command(uuid, text, jsonb),
  private.finish_command(uuid, jsonb), private.apply_graph(uuid, jsonb),
  private.add_map_member(uuid, text, text),
  public.create_map(jsonb, jsonb, uuid), public.save_graph(uuid, bigint, jsonb, uuid), public.get_map(uuid)
  from public, anon, authenticated, service_role;
-- Policies and get_map call map_role as the player. Constraints call the pure checks.
grant execute on function private.map_role(uuid), private.is_link(text), private.links_valid(text[]),
  private.is_point(jsonb) to authenticated;
grant execute on function public.create_map(jsonb, jsonb, uuid), public.save_graph(uuid, bigint, jsonb, uuid),
  public.get_map(uuid) to authenticated;

-- 20261217000400_rewards_and_seasons.sql
-- B04 · Completion, undo, daily goals, purchases and seasons.
-- The rules follow src/store/progress.js (transitionTask), season.ts and profile.ts.
-- Every command locks the player's totals row before anything else, so one player's
-- reward operations run one at a time and cannot award twice, whatever their request IDs.

-- Test clock. Production leaves this table empty and the database time applies. Only an
-- administrator can write it; tests set it inside a transaction that rolls back.
create table private.clock (
  id boolean primary key default true check (id),
  frozen_at timestamptz not null
);
alter table private.clock enable row level security;

create function private.now() returns timestamptz
language sql stable set search_path = ''
as $$ select coalesce((select c.frozen_at from private.clock as c), now()) $$;

-- The player's wall-clock time. The time zone is server-controlled (B02), so a player cannot
-- move their day boundary to claim a daily reward twice.
create function private.local_now(p_user_id text) returns timestamp
language sql stable set search_path = ''
as $$
  select private.now() at time zone coalesce(
    (select p.timezone from public.preferences as p where p.user_id = p_user_id), 'UTC')
$$;

create function private.rank_name(p_xp integer) returns text
language sql immutable set search_path = ''
as $$
  select r.name from (values
    (0, 'Bronze III'), (200, 'Bronze II'), (500, 'Bronze I'),
    (900, 'Silver III'), (1400, 'Silver II'), (2000, 'Silver I'),
    (2800, 'Gold III'), (3700, 'Gold II'), (4700, 'Gold I'),
    (6000, 'Platinum III'), (7500, 'Platinum II'), (9000, 'Platinum I'),
    (11000, 'Diamond III'), (13000, 'Diamond II'), (15000, 'Diamond I'),
    (17500, 'Master III'), (20000, 'Master II'), (22500, 'Master I'),
    (27000, 'Grandmaster'), (36000, 'Apex')) as r(floor, name)
  where r.floor <= greatest(p_xp, 0) order by r.floor desc limit 1
$$;

-- Cosmetics and prices. Players read the catalog; only the server charges for items.
create table public.catalog (
  item_id text primary key check (length(item_id) between 1 and 40),
  slot text not null check (slot in ('coat', 'collar', 'accessory', 'effect')),
  price integer not null check (price between 0 and 100000)
);
insert into public.catalog (item_id, slot, price) values
  ('Tuxedo', 'coat', 0), ('Tabby', 'coat', 0), ('Panda', 'coat', 0), ('Ginger', 'coat', 500),
  ('No collar', 'collar', 0), ('Sage', 'collar', 0), ('Rose', 'collar', 0), ('Sunbell', 'collar', 50),
  ('None', 'accessory', 0), ('Glasses', 'accessory', 150), ('Headphones', 'accessory', 300),
  ('Crown', 'accessory', 750), ('No effect', 'effect', 0), ('Stardust', 'effect', 1000);

-- Cached totals. The ledgers below are the record; tests reconcile the two.
-- last_day is the player's local date. season_day runs 1 to 90 like the local game.
-- base_* hold the start-of-day values so a same-day undo restores the streak exactly.
create table public.player_totals (
  user_id text primary key references public.profiles(user_id) on delete cascade,
  lifetime_xp integer not null default 0 check (lifetime_xp >= 0),
  season_number integer not null default 1 check (season_number >= 1),
  season_day integer not null default 1 check (season_day between 1 and 90),
  season_xp integer not null default 0 check (season_xp >= 0),
  season_peak integer not null default 0 check (season_peak >= season_xp),
  season_tasks integer not null default 0 check (season_tasks >= 0),
  season_bosses integer not null default 0 check (season_bosses >= 0),
  season_gold integer not null default 0 check (season_gold >= 0),
  last_day date not null,
  daily_xp integer not null default 0 check (daily_xp between 0 and 500),
  streak integer not null default 0 check (streak >= 0),
  idle_days integer not null default 0 check (idle_days >= 0),
  base_daily integer not null default 0 check (base_daily between 0 and 500),
  base_idle integer not null default 0 check (base_idle >= 0),
  base_streak integer not null default 0 check (base_streak >= 0),
  coins integer not null default 0 check (coins >= 0),
  goal_days integer not null default 0 check (goal_days >= 0),
  claimed_day date,
  recap_seen_through integer not null default 0 check (recap_seen_through between 0 and season_number),
  badges text[] not null default '{Explorer}',
  owned text[] not null default '{}',
  stats jsonb not null default '{"Tech": 0, "Fitness": 0, "Academics": 0, "Creative": 0}'
    check (jsonb_typeof(stats) = 'object'),
  updated_at timestamptz not null default now()
);

-- XP ledger. A completion records its award, even a capped award of 0 XP. A same-day undo
-- appends a reversal. Each award can be reversed once. Content edits never delete history,
-- so task and map IDs are kept without foreign keys.
create table public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(user_id) on delete cascade,
  map_id uuid not null,
  task_id uuid not null,
  season_number integer not null check (season_number >= 1),
  local_day date not null,
  delta integer not null check (delta between -500 and 500),
  reason text not null check (reason in ('complete', 'reopen')),
  reverses_id uuid unique,
  from_node uuid,
  checks_before uuid[] not null default '{}',
  request_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (user_id, id),
  foreign key (user_id, reverses_id) references public.xp_events(user_id, id),
  check ((reason = 'reopen') = (reverses_id is not null)),
  check ((reason = 'complete' and delta >= 0) or (reason = 'reopen' and delta <= 0))
);
create index xp_events_user on public.xp_events (user_id, season_number);

-- The award a done task holds. A reopened task from an earlier day keeps its award, which is
-- what makes reopening it again practice-only.
alter table public.task_progress add column award_id uuid,
  add foreign key (user_id, award_id) references public.xp_events(user_id, id);

-- Gold ledger. The source key makes each daily goal and each purchase happen at most once.
create table public.wallet_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(user_id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null check (reason in ('goal', 'purchase')),
  label text not null check (length(label) <= 80),
  source_key text not null check (length(source_key) <= 80),
  local_day date not null,
  request_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  unique (user_id, source_key)
);

create table public.season_results (
  user_id text not null references public.profiles(user_id) on delete cascade,
  number integer not null check (number >= 1),
  xp integer not null check (xp >= 0),
  peak integer not null check (peak >= xp),
  rank text not null,
  tasks integer not null check (tasks >= 0),
  bosses integer not null check (bosses >= 0),
  gold integer not null check (gold >= 0),
  ended_on date not null,
  primary key (user_id, number)
);

-- The activity heatmap. A day with no XP and no tasks has no row, as in the local log.
create table public.daily_activity (
  user_id text not null references public.profiles(user_id) on delete cascade,
  local_day date not null,
  xp integer not null check (xp >= 0),
  tasks integer not null check (tasks >= 0),
  primary key (user_id, local_day)
);

-- Text and link proofs for bosses and challenges. Image proofs need private Storage (B06).
create table public.proofs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(user_id) on delete cascade,
  map_id uuid not null,
  task_id uuid not null,
  award_id uuid not null,
  detail text check (length(detail) <= 4000),
  link text check (private.is_link(link)),
  gain integer not null check (gain between 0 and 500),
  created_at timestamptz not null default clock_timestamp(),
  check (detail is not null or link is not null),
  foreign key (user_id, award_id) references public.xp_events(user_id, id)
);
create index proofs_user on public.proofs (user_id, created_at);

-- Approval provisions totals with the profile. Existing profiles get theirs here.
create function private.create_totals() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.player_totals (user_id, last_day)
  values (new.user_id, private.local_now(new.user_id)::date)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
create trigger profiles_totals after insert on public.profiles
  for each row execute function private.create_totals();
insert into public.player_totals (user_id, last_day)
select p.user_id, private.local_now(p.user_id)::date from public.profiles as p
on conflict (user_id) do nothing;

create function private.save_player(p public.player_totals) returns void
language sql security definer set search_path = ''
as $$
  update public.player_totals as t set
    lifetime_xp = p.lifetime_xp, season_number = p.season_number, season_day = p.season_day,
    season_xp = p.season_xp, season_peak = p.season_peak, season_tasks = p.season_tasks,
    season_bosses = p.season_bosses, season_gold = p.season_gold, last_day = p.last_day,
    daily_xp = p.daily_xp, streak = p.streak, idle_days = p.idle_days, base_daily = p.base_daily,
    base_idle = p.base_idle, base_streak = p.base_streak, coins = p.coins, goal_days = p.goal_days,
    claimed_day = p.claimed_day, recap_seen_through = p.recap_seen_through, badges = p.badges,
    owned = p.owned, stats = p.stats, updated_at = clock_timestamp()
  where t.user_id = p.user_id
$$;

-- Lock the totals row, then roll the day forward like rollToDay. A missed boundary records
-- one season result, never one per wholly absent season.
create function private.lock_player(p_user_id text) returns public.player_totals
language plpgsql security definer set search_path = ''
as $$
declare
  v public.player_totals;
  v_today date := private.local_now(p_user_id)::date;
  v_diff integer;
  v_index integer;
  v_elapsed integer;
begin
  select * into v from public.player_totals as t where t.user_id = p_user_id for update;
  if not found then perform private.fail('FORBIDDEN', 'PT403'); end if;
  v_diff := v_today - v.last_day;
  if v_diff <= 0 then return v; end if;
  v_index := v.season_day - 1 + v_diff;
  v_elapsed := v_index / 90;
  if v_elapsed > 0 then
    insert into public.season_results (user_id, number, xp, peak, rank, tasks, bosses, gold, ended_on)
    values (p_user_id, v.season_number, v.season_xp, greatest(v.season_peak, v.season_xp),
      private.rank_name(v.season_xp), v.season_tasks, v.season_bosses, v.season_gold,
      v.last_day + 90 - v.season_day);
    v.season_number := v.season_number + v_elapsed;
    v.season_xp := 0; v.season_peak := 0; v.season_tasks := 0;
    v.season_bosses := 0; v.season_gold := 0;
  end if;
  v.season_day := v_index % 90 + 1;
  v.streak := case when v_diff > 1 or v.daily_xp = 0 then 0 else v.streak end;
  v.daily_xp := 0;
  v.idle_days := v.idle_days + v_diff;
  v.last_day := v_today;
  v.base_daily := 0; v.base_idle := v.idle_days; v.base_streak := v.streak;
  perform private.save_player(v);
  return v;
end;
$$;

-- Titles and the daily goal reward, as awardProfile does after each change.
create function private.award_profile(p_user_id text, p_completed boolean, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v public.player_totals;
  v_goal integer;
  v_new text[] := '{}';
  v_payout integer := 0;
  v_bonus boolean;
begin
  select * into v from public.player_totals as t where t.user_id = p_user_id;
  v_goal := coalesce((select p.goal from public.preferences as p where p.user_id = p_user_id), 250);
  if not 'Explorer' = any(v.badges) then v_new := v_new || 'Explorer'::text; end if;
  if not 'Consistent Learner' = any(v.badges) and v.streak >= 7 then
    v_new := v_new || 'Consistent Learner'::text;
  end if;
  if not 'Trailblazer' = any(v.badges) and v.lifetime_xp >= 1000 then
    v_new := v_new || 'Trailblazer'::text;
  end if;
  if not 'Quest Master' = any(v.badges) and exists (
      select from public.task_progress as tp join public.nodes as n on n.id = tp.task_id
      where tp.user_id = p_user_id and tp.done and n.retired_at is null and (n.kind = 'Boss' or n.challenge)) then
    v_new := v_new || 'Quest Master'::text;
  end if;
  if p_completed and not 'Night Owl' = any(v.badges) and v.daily_xp > 0
      and extract(hour from private.local_now(p_user_id)) >= 21 then
    v_new := v_new || 'Night Owl'::text;
  end if;
  if v.daily_xp >= v_goal and (v.claimed_day is null or v.last_day > v.claimed_day) then
    v.goal_days := v.goal_days + 1;
    v_bonus := v.goal_days % 7 = 0;
    v_payout := 50 + case when v_bonus then 100 else 0 end;
    insert into public.wallet_events (user_id, amount, reason, label, source_key, local_day, request_id)
    values (p_user_id, v_payout, 'goal', case when v_bonus then 'Daily goal + 7-goal bonus' else 'Daily goal' end,
      'goal:' || to_char(v.last_day, 'YYYY-MM-DD'), v.last_day, p_request_id);
    v.coins := v.coins + v_payout;
    v.season_gold := v.season_gold + v_payout;
    v.claimed_day := v.last_day;
  end if;
  if v_payout > 0 or cardinality(v_new) > 0 then
    v.badges := v.badges || v_new;
    perform private.save_player(v);
  end if;
  return jsonb_build_object('gold', v_payout, 'badges', to_jsonb(v_new));
end;
$$;

create function private.player_json(p_user_id text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'playerId', t.user_id, 'seasonNumber', t.season_number, 'day', t.season_day,
    'today', to_char(t.last_day, 'YYYY-MM-DD'), 'lastDay', t.last_day - date '1970-01-01',
    'xp', t.season_xp, 'daily', t.daily_xp, 'lifetimeXp', t.lifetime_xp,
    'level', 1 + t.lifetime_xp / 500, 'rank', private.rank_name(t.season_xp),
    'streak', t.streak, 'idleDays', t.idle_days, 'coins', t.coins, 'goal', coalesce(p.goal, 250),
    'goalDays', t.goal_days, 'claimedDay', coalesce(t.claimed_day - date '1970-01-01', -1),
    'seasonPeak', t.season_peak, 'seasonTasks', t.season_tasks, 'seasonBosses', t.season_bosses,
    'seasonGold', t.season_gold, 'recapSeenThrough', t.recap_seen_through,
    'badges', to_jsonb(t.badges), 'owned', to_jsonb(t.owned), 'stats', t.stats,
    'outfit', f.cat_style)
  from public.player_totals as t
  left join public.preferences as p on p.user_id = t.user_id
  left join public.profiles as f on f.user_id = t.user_id
  where t.user_id = p_user_id
$$;

-- phaseOf: a phase is its own chapter, a boss has none, a quest belongs to the first phase
-- with an edge to it, and a phase step belongs to its phase.
create function private.phase_of(p_map_id uuid, p_id uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kind text;
begin
  select n.kind into v_kind from public.nodes as n
  where n.id = p_id and n.map_id = p_map_id and n.retired_at is null;
  if v_kind = 'Phase' then return p_id; end if;
  if v_kind = 'Boss' then return null; end if;
  if v_kind = 'Quest' then
    return (select p.id from public.nodes as p
      join public.edges as e on e.map_id = p.map_id and e.source_id = p.id and e.target_id = p_id
      where p.map_id = p_map_id and p.kind = 'Phase' and p.retired_at is null
      order by p.ordinal limit 1);
  end if;
  return (select s.node_id from public.node_steps as s join public.nodes as p on p.id = s.node_id
    where s.id = p_id and s.map_id = p_map_id and s.retired_at is null
      and p.kind = 'Phase' and p.retired_at is null);
end;
$$;

-- A phase is done when every one of its tasks is done or optional and at least one is done.
create function private.phase_done(p_user_id text, p_map_id uuid, p_phase_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  with list as (
    select coalesce(tp.done, false) as done, p.optional
    from public.node_steps as s join public.nodes as p on p.id = s.node_id
    left join public.task_progress as tp on tp.user_id = p_user_id and tp.task_id = s.id
    where s.node_id = p_phase_id and s.map_id = p_map_id and s.retired_at is null and p.retired_at is null
    union all
    select coalesce(tp.done, false), q.optional
    from public.edges as e join public.nodes as q on q.map_id = e.map_id and q.id = e.target_id
    left join public.task_progress as tp on tp.user_id = p_user_id and tp.task_id = q.id
    where e.map_id = p_map_id and e.source_id = p_phase_id and q.kind = 'Quest' and q.retired_at is null
      and private.phase_of(p_map_id, q.id) = p_phase_id)
  select coalesce(bool_and(l.done or l.optional) and bool_or(l.done), false) from list as l
$$;

create function private.chapter_done(p_user_id text, p_map_id uuid, p_node_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when p_kind = 'Phase' then private.phase_done(p_user_id, p_map_id, p_node_id)
    else coalesce((select tp.done from public.task_progress as tp
      where tp.user_id = p_user_id and tp.task_id = p_node_id), false) end
$$;

-- A playable task's kind, XP before the streak bonus, boss flag and chapter. A phase splits its
-- XP over its live steps by position, the first steps taking the remainder.
create function private.task_info(p_map_id uuid, p_task_id uuid,
  out o_kind text, out o_xp integer, out o_boss boolean, out o_phase uuid, out o_proof text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_phase public.nodes;
  v_count integer;
  v_index integer;
begin
  select n.kind, n.xp, n.kind = 'Boss' or n.challenge, n.proof_type
    into o_kind, o_xp, o_boss, o_proof
  from public.nodes as n
  where n.id = p_task_id and n.map_id = p_map_id and n.retired_at is null and n.kind <> 'Phase';
  if found then
    o_phase := private.phase_of(p_map_id, p_task_id);
    return;
  end if;
  select p.* into v_phase from public.node_steps as s join public.nodes as p on p.id = s.node_id
  where s.id = p_task_id and s.map_id = p_map_id and s.retired_at is null
    and p.kind = 'Phase' and p.retired_at is null;
  if not found then return; end if;
  select count(*), count(*) filter (where s.ordinal < (
      select t.ordinal from public.node_steps as t where t.id = p_task_id))
    into v_count, v_index
  from public.node_steps as s where s.node_id = v_phase.id and s.retired_at is null;
  o_kind := 'Step'; o_boss := false; o_phase := v_phase.id;
  o_xp := v_phase.xp / v_count + (v_index < v_phase.xp % v_count)::integer;
end;
$$;

create function private.task_result(p_user_id text, p_map_id uuid, p_task_id uuid, p_delta integer,
  p_review boolean, p_rewards jsonb) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('mapId', p_map_id, 'taskId', p_task_id,
    'done', coalesce(tp.done, false), 'version', coalesce(tp.version, 0),
    'xp', p_delta, 'review', p_review, 'current', mp.current_node_id,
    'gold', p_rewards -> 'gold', 'badges', p_rewards -> 'badges',
    'player', private.player_json(p_user_id))
  from public.map_progress as mp
  left join public.task_progress as tp on tp.user_id = mp.user_id and tp.task_id = p_task_id
  where mp.user_id = p_user_id and mp.map_id = p_map_id
$$;

-- One atomic task transition, as transitionTask does. Lock order: totals, roadmap (shared,
-- against concurrent graph saves), map progress, task progress.
create function private.transition(p_map_id uuid, p_task_id uuid, p_done boolean,
  p_expected_version bigint, p_proof jsonb, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_t public.player_totals;
  v_result jsonb;
  v_category text;
  v_state public.map_progress;
  v_info record;
  v_row public.task_progress;
  v_award public.xp_events;
  v_review boolean;
  v_amount integer;
  v_delta integer;
  v_count integer;
  v_restore boolean;
  v_detail text;
  v_link text;
  v_event uuid;
  v_before uuid[];
  v_from uuid;
  v_base uuid;
  v_next uuid;
  v_previous uuid;
  v_valid boolean;
  v_current uuid;
  v_phase_done boolean := false;
  v_rewards jsonb;
begin
  if private.map_role(p_map_id) is null then perform private.fail('NOT_FOUND', 'PT404'); end if;
  v_t := private.lock_player(v_uid);
  v_result := private.claim_command(p_request_id,
    case when p_done then 'complete_task' else 'reopen_task' end,
    jsonb_build_array(p_map_id, p_task_id, p_expected_version, p_proof));
  if v_result is not null then return v_result; end if;

  select r.category into v_category from public.roadmaps as r where r.id = p_map_id for share;
  select * into v_state from public.map_progress as mp
  where mp.user_id = v_uid and mp.map_id = p_map_id for update;
  if not found then perform private.fail('NOT_FOUND', 'PT404'); end if;
  if v_state.archived_at is not null or v_state.paused or v_state.started_on > v_t.last_day then
    perform private.fail('MAP_LOCKED', 'PT409');
  end if;
  select * into v_info from private.task_info(p_map_id, p_task_id);
  if v_info.o_kind is null then perform private.fail('NOT_FOUND', 'PT404'); end if;

  select * into v_row from public.task_progress as tp
  where tp.user_id = v_uid and tp.task_id = p_task_id for update;
  -- Asking for the state the task is already in changes nothing, even with a new request ID.
  if coalesce(v_row.done, false) = p_done then
    return private.finish_command(p_request_id,
      private.task_result(v_uid, p_map_id, p_task_id, 0, false, '{"gold": 0, "badges": []}'));
  end if;
  if p_expected_version is distinct from coalesce(v_row.version, 0) then
    perform private.fail('STALE_VERSION', 'PT409');
  end if;

  if v_row.award_id is not null then
    select * into v_award from public.xp_events as e where e.user_id = v_uid and e.id = v_row.award_id;
  end if;
  -- An award from another day or season is banked: reopening and redoing it is practice only.
  -- A done task without an award (imported history) is treated the same way.
  v_review := (v_award.id is null and not p_done) or (v_award.id is not null and
    (v_award.local_day <> v_t.last_day or v_award.season_number <> v_t.season_number));

  if p_done and p_proof is not null then
    if jsonb_typeof(p_proof) <> 'object'
        or exists (select from jsonb_object_keys(p_proof) as k where k not in ('detail', 'link'))
        or (p_proof ? 'detail' and jsonb_typeof(p_proof -> 'detail') <> 'string')
        or (p_proof ? 'link' and jsonb_typeof(p_proof -> 'link') <> 'string') then
      perform private.fail('INVALID_PROOF');
    end if;
    v_detail := nullif(btrim(p_proof ->> 'detail'), '');
    v_link := nullif(btrim(p_proof ->> 'link'), '');
    if length(v_detail) > 4000 or (v_link is not null and not private.is_link(v_link)) then
      perform private.fail('INVALID_PROOF');
    end if;
  end if;
  if p_done and v_info.o_boss and not v_review then
    if v_detail is null and v_link is null then perform private.fail('PROOF_REQUIRED'); end if;
    if v_info.o_proof = 'image' or (v_info.o_proof = 'text' and v_detail is null)
        or (v_info.o_proof = 'link' and v_link is null) then
      perform private.fail('INVALID_PROOF');
    end if;
  end if;

  v_amount := case
    when v_review then 0
    when not p_done then least(v_t.season_xp, v_t.daily_xp, v_award.delta)
    else greatest(0, least(500 - v_t.daily_xp,
      round(v_info.o_xp * case when v_t.streak >= 7 then 1.25 else 1 end)::integer)) end;
  v_delta := case when p_done then v_amount else -v_amount end;
  v_count := case when v_review then 0 when p_done then 1 else -1 end;
  v_restore := not p_done and not v_review and v_t.daily_xp + v_delta = v_t.base_daily;
  v_from := coalesce(private.phase_of(p_map_id, v_state.current_node_id), v_state.current_node_id);

  if v_info.o_kind <> 'Step' and p_done and not v_review then
    v_before := array(select c.item_id from public.item_checks as c
      join public.node_steps as s on s.id = c.item_id
      where c.user_id = v_uid and s.node_id = p_task_id and s.retired_at is null and c.checked
      order by s.ordinal);
  end if;
  if p_done and not v_review then
    insert into public.xp_events (user_id, map_id, task_id, season_number, local_day, delta, reason,
      from_node, checks_before, request_id)
    values (v_uid, p_map_id, p_task_id, v_t.season_number, v_t.last_day, v_amount, 'complete',
      v_from, coalesce(v_before, '{}'), p_request_id)
    returning id into v_event;
  elsif not p_done and not v_review then
    insert into public.xp_events (user_id, map_id, task_id, season_number, local_day, delta, reason,
      reverses_id, request_id)
    values (v_uid, p_map_id, p_task_id, v_t.season_number, v_t.last_day, v_delta, 'reopen',
      v_award.id, p_request_id);
    v_event := null;
  else
    v_event := v_row.award_id;
  end if;

  insert into public.task_progress as tp (user_id, map_id, task_id, done, completed_at, version, award_id)
  values (v_uid, p_map_id, p_task_id, p_done, case when p_done then private.now() end, 1, v_event)
  on conflict (user_id, task_id) do update set done = excluded.done,
    completed_at = excluded.completed_at, version = tp.version + 1, award_id = excluded.award_id;

  -- Completing a quest or boss ticks its checklist. Undo restores the ticks from before.
  if v_info.o_kind <> 'Step' then
    insert into public.item_checks as c (user_id, map_id, item_id, checked)
    select v_uid, p_map_id, s.id, p_done or s.id = any(coalesce(v_award.checks_before, '{}'))
    from public.node_steps as s where s.node_id = p_task_id and s.retired_at is null
    on conflict (user_id, item_id) do update set checked = excluded.checked;
  end if;

  if p_done and not v_review and (v_detail is not null or v_link is not null) then
    insert into public.proofs (user_id, map_id, task_id, award_id, detail, link, gain)
    values (v_uid, p_map_id, p_task_id, v_event, v_detail, v_link, v_amount);
  end if;
  if not v_review then
    insert into public.daily_activity as a (user_id, local_day, xp, tasks)
    values (v_uid, v_t.last_day, greatest(0, v_delta), greatest(0, v_count))
    on conflict (user_id, local_day) do update
      set xp = greatest(0, a.xp + v_delta), tasks = greatest(0, a.tasks + v_count);
    delete from public.daily_activity as a
    where a.user_id = v_uid and a.local_day = v_t.last_day and a.xp = 0 and a.tasks = 0;
  end if;

  v_t.streak := case when v_restore then v_t.base_streak
    else v_t.streak + (v_delta > 0 and v_t.daily_xp = 0)::integer end;
  v_t.idle_days := case when v_restore then v_t.base_idle
    when not p_done or v_review then v_t.idle_days else 0 end;
  v_t.daily_xp := v_t.daily_xp + v_delta;
  v_t.season_xp := v_t.season_xp + v_delta;
  v_t.lifetime_xp := v_t.lifetime_xp + v_delta;
  v_t.season_peak := greatest(v_t.season_peak, v_t.season_xp);
  v_t.season_tasks := greatest(0, v_t.season_tasks + v_count);
  if v_info.o_boss then v_t.season_bosses := greatest(0, v_t.season_bosses + v_count); end if;
  v_t.stats := jsonb_set(v_t.stats, array[v_category],
    to_jsonb(greatest(0, coalesce((v_t.stats ->> v_category)::integer, 0) + v_delta)));
  perform private.save_player(v_t);
  v_rewards := private.award_profile(v_uid, p_done and not v_review, p_request_id);

  -- Move the cat as transitionTask does.
  if v_info.o_phase is not null then
    v_phase_done := private.phase_done(v_uid, p_map_id, v_info.o_phase);
  end if;
  if v_phase_done then
    select n.id into v_next from public.nodes as n
    where n.map_id = p_map_id and n.retired_at is null and n.kind <> 'Quest'
      and n.ordinal > (select p.ordinal from public.nodes as p where p.id = v_info.o_phase)
      and not private.chapter_done(v_uid, p_map_id, n.id, n.kind)
    order by n.ordinal limit 1;
  end if;
  v_base := coalesce(v_info.o_phase, case when v_info.o_kind = 'Quest' then v_from else p_task_id end);
  if p_done then
    v_current := coalesce(v_next, v_base);
  else
    v_previous := coalesce(private.phase_of(p_map_id, v_award.from_node), v_award.from_node);
    v_valid := exists (select from public.nodes as n where n.id = v_previous and n.map_id = p_map_id
      and n.retired_at is null and n.kind <> 'Quest');
    v_current := case when v_valid then v_previous else v_base end;
    if v_from is distinct from v_base and v_info.o_phase is not null and not v_phase_done
        and (not v_valid or v_previous = v_from) then
      v_current := v_base;
    end if;
  end if;
  update public.map_progress as mp
  set current_node_id = coalesce(v_current, mp.current_node_id), version = mp.version + 1
  where mp.user_id = v_uid and mp.map_id = p_map_id;

  return private.finish_command(p_request_id,
    private.task_result(v_uid, p_map_id, p_task_id, v_delta, v_review, v_rewards));
end;
$$;

-- complete_task / reopen_task. expected_version is the task's version from get_map, or 0 for
-- a task the player has never touched. Proof is {"detail": text, "link": url} for bosses.
create function public.complete_task(p_map_id uuid, p_task_id uuid, p_expected_version bigint,
  p_proof jsonb, p_request_id uuid) returns jsonb
language sql security definer set search_path = ''
as $$ select private.transition(p_map_id, p_task_id, true, p_expected_version, p_proof, p_request_id) $$;

create function public.reopen_task(p_map_id uuid, p_task_id uuid, p_expected_version bigint,
  p_request_id uuid) returns jsonb
language sql security definer set search_path = ''
as $$ select private.transition(p_map_id, p_task_id, false, p_expected_version, null, p_request_id) $$;

-- The daily goal is 100, 250 or 400 XP. Raising or lowering it can pay today's goal at once.
create function public.set_goal(p_goal integer, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_result jsonb;
  v_rewards jsonb;
begin
  perform private.lock_player(v_uid);
  v_result := private.claim_command(p_request_id, 'set_goal', to_jsonb(p_goal));
  if v_result is not null then return v_result; end if;
  if p_goal is null or p_goal not in (100, 250, 400) then perform private.fail('INVALID_GOAL'); end if;
  update public.preferences as p set goal = p_goal where p.user_id = v_uid;
  v_rewards := private.award_profile(v_uid, false, p_request_id);
  return private.finish_command(p_request_id, jsonb_build_object('gold', v_rewards -> 'gold',
    'badges', v_rewards -> 'badges', 'player', private.player_json(v_uid)));
end;
$$;

-- Buy an item if needed and wear it, as equip does. Owned and free items cost nothing.
create function public.purchase_item(p_item_id text, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_t public.player_totals;
  v_result jsonb;
  v_item public.catalog;
  v_cost integer;
begin
  v_t := private.lock_player(v_uid);
  v_result := private.claim_command(p_request_id, 'purchase_item', to_jsonb(p_item_id));
  if v_result is not null then return v_result; end if;
  select * into v_item from public.catalog as c where c.item_id = p_item_id;
  if not found then perform private.fail('UNKNOWN_ITEM'); end if;
  v_cost := case when v_item.item_id = any(v_t.owned) then 0 else v_item.price end;
  if v_cost > v_t.coins then perform private.fail('INSUFFICIENT_GOLD', 'PT409'); end if;
  if v_cost > 0 then
    insert into public.wallet_events (user_id, amount, reason, label, source_key, local_day, request_id)
    values (v_uid, -v_cost, 'purchase', v_item.item_id, 'item:' || v_item.item_id, v_t.last_day, p_request_id);
    v_t.coins := v_t.coins - v_cost;
    v_t.owned := v_t.owned || v_item.item_id;
    perform private.save_player(v_t);
  end if;
  update public.profiles as f set cat_style = jsonb_set(f.cat_style, array[v_item.slot], to_jsonb(v_item.item_id))
  where f.user_id = v_uid;
  return private.finish_command(p_request_id, jsonb_build_object('item', v_item.item_id, 'cost', v_cost,
    'player', private.player_json(v_uid)));
end;
$$;

-- Start the next season on day 90, as startNextSeason does. Today's XP cap and goal claim stay
-- used. Level, gold, cosmetics, maps and streak carry over.
create function public.start_season(p_expected integer, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_t public.player_totals;
  v_result jsonb;
begin
  v_t := private.lock_player(v_uid);
  v_result := private.claim_command(p_request_id, 'start_season', to_jsonb(p_expected));
  if v_result is not null then return v_result; end if;
  if p_expected is distinct from v_t.season_number then perform private.fail('STALE_VERSION', 'PT409'); end if;
  if v_t.season_day <> 90 then perform private.fail('SEASON_NOT_OVER', 'PT409'); end if;
  insert into public.season_results (user_id, number, xp, peak, rank, tasks, bosses, gold, ended_on)
  values (v_uid, v_t.season_number, v_t.season_xp, greatest(v_t.season_peak, v_t.season_xp),
    private.rank_name(v_t.season_xp), v_t.season_tasks, v_t.season_bosses, v_t.season_gold, v_t.last_day);
  v_t.season_number := v_t.season_number + 1;
  v_t.season_day := 1;
  v_t.season_xp := 0; v_t.season_peak := 0; v_t.season_tasks := 0;
  v_t.season_bosses := 0; v_t.season_gold := 0;
  v_t.recap_seen_through := p_expected;
  perform private.save_player(v_t);
  return private.finish_command(p_request_id, jsonb_build_object('player', private.player_json(v_uid)));
end;
$$;

-- The player's totals after rolling to today, season history, recent gold and the recap that
-- is due, if any. Rolling is idempotent, so this read needs no request ID.
create function public.get_player() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_t public.player_totals;
  v_rewards jsonb;
  v_due integer;
begin
  v_t := private.lock_player(v_uid);
  v_rewards := private.award_profile(v_uid, false, null);
  select * into v_t from public.player_totals as t where t.user_id = v_uid;
  v_due := case when v_t.season_day = 90 then v_t.season_number else
    (select max(r.number) from public.season_results as r where r.user_id = v_uid) end;
  return private.player_json(v_uid) || jsonb_build_object(
    'recapDue', case when v_due > v_t.recap_seen_through then v_due end,
    'awarded', v_rewards,
    'history', coalesce((select jsonb_agg(jsonb_build_object('number', r.number, 'xp', r.xp,
        'peak', r.peak, 'rank', r.rank, 'tasks', r.tasks, 'bosses', r.bosses, 'gold', r.gold,
        'ended', r.ended_on - date '1970-01-01') order by r.number desc)
      from public.season_results as r where r.user_id = v_uid), '[]'::jsonb),
    'wallet', coalesce((select jsonb_agg(jsonb_build_object('day', w.local_day - date '1970-01-01',
        'label', w.label, 'amount', w.amount) order by w.created_at desc, w.id)
      from (select * from public.wallet_events as x where x.user_id = v_uid
            order by x.created_at desc, x.id limit 30) as w), '[]'::jsonb));
end;
$$;

-- Mark the due season recap as seen, as showRecap does.
create function public.see_recap(p_number integer) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_t public.player_totals;
  v_due integer;
begin
  v_t := private.lock_player(v_uid);
  v_due := case when v_t.season_day = 90 then v_t.season_number else
    (select max(r.number) from public.season_results as r where r.user_id = v_uid) end;
  if p_number = v_due and v_due > v_t.recap_seen_through then
    v_t.recap_seen_through := v_due;
    perform private.save_player(v_t);
  end if;
  return private.player_json(v_uid);
end;
$$;

-- get_map now also returns each task's version and award, so the client can send
-- expected_version and show banked credit. Otherwise unchanged from B03.
create or replace function public.get_map(p_map_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_map public.roadmaps;
  v_state public.map_progress;
  v_current uuid;
begin
  if v_uid is null then raise exception using message = 'SIGN_IN_REQUIRED', errcode = 'PT401'; end if;
  if not private.is_admitted() then raise exception using message = 'FORBIDDEN', errcode = 'PT403'; end if;
  select * into v_map from public.roadmaps as r where r.id = p_map_id;
  if not found then raise exception using message = 'NOT_FOUND', errcode = 'PT404'; end if;
  select * into v_state from public.map_progress as p where p.user_id = v_uid and p.map_id = p_map_id;
  select n.id into v_current from public.nodes as n where n.map_id = p_map_id
  order by (n.id is distinct from v_state.current_node_id), (n.kind = 'Quest'), n.ordinal limit 1;

  return jsonb_build_object(
    'graph', jsonb_build_object(
      'id', v_map.id, 'title', v_map.title, 'category', v_map.category, 'level', v_map.level,
      'hours', v_map.hours, 'days', v_map.days, 'revision', v_map.revision,
      'nodes', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id', n.id, 'kind', n.kind, 'title', n.title, 'position', n.position, 'mobile', n.mobile,
            'xp', n.xp, 'prompt', n.prompt, 'level', n.level, 'resource', n.resource, 'proofType', n.proof_type))
          || jsonb_build_object('resources', to_jsonb(n.resources), 'optional', n.optional,
            'challenge', n.challenge, 'steps', coalesce((
              select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) order by s.ordinal)
              from public.node_steps as s where s.node_id = n.id), '[]'::jsonb))
          order by n.ordinal)
        from public.nodes as n where n.map_id = p_map_id), '[]'::jsonb),
      'edges', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id', e.id, 'source', e.source_id, 'target', e.target_id,
            'sourceHandle', e.source_handle, 'targetHandle', e.target_handle)) order by e.ordinal)
        from public.edges as e where e.map_id = p_map_id), '[]'::jsonb)),
    'progress', jsonb_build_object(
      'playerId', v_uid, 'mapId', p_map_id,
      'state', jsonb_strip_nulls(jsonb_build_object(
        'current', v_current, 'paused', coalesce(v_state.paused, false),
        'start', to_char(v_state.started_on, 'YYYY-MM-DD'),
        'archivedAt', (extract(epoch from v_state.archived_at) * 1000)::bigint,
        'reference', v_state.reference, 'imported', coalesce(v_state.imported, false),
        'pdfName', v_state.pdf_name)),
      'nodes', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id', n.id, 'done', coalesce(t.done, false), 'version', coalesce(t.version, 0),
            'award', case when a.id is not null then jsonb_build_object('xp', a.delta,
              'day', a.local_day - date '1970-01-01', 'season', a.season_number, 'key', a.id,
              'from', a.from_node) end,
            'before', case when a.id is not null then to_jsonb(a.checks_before) end,
            'notes', p.notes, 'source', p.source,
            'dueOn', to_char(p.due_on, 'YYYY-MM-DD'), 'unscheduled', p.due_on is null))
          || jsonb_build_object('steps', coalesce((
              select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                  'id', s.id,
                  'checked', case when n.kind = 'Phase' then coalesce(st.done, false) else coalesce(c.checked, false) end,
                  'version', case when n.kind = 'Phase' then coalesce(st.version, 0) end,
                  'award', case when sa.id is not null then jsonb_build_object('xp', sa.delta,
                    'day', sa.local_day - date '1970-01-01', 'season', sa.season_number, 'key', sa.id,
                    'from', sa.from_node) end,
                  'dueOn', to_char(sp.due_on, 'YYYY-MM-DD'))) order by s.ordinal)
              from public.node_steps as s
              left join public.task_progress as st on st.user_id = v_uid and st.task_id = s.id
              left join public.xp_events as sa on sa.user_id = v_uid and sa.id = st.award_id
              left join public.item_checks as c on c.user_id = v_uid and c.item_id = s.id
              left join public.task_plans as sp on sp.user_id = v_uid and sp.target_id = s.id
              where s.node_id = n.id), '[]'::jsonb))
          order by n.ordinal)
        from public.nodes as n
        left join public.task_progress as t on t.user_id = v_uid and t.task_id = n.id
        left join public.xp_events as a on a.user_id = v_uid and a.id = t.award_id
        left join public.task_plans as p on p.user_id = v_uid and p.target_id = n.id
        where n.map_id = p_map_id), '[]'::jsonb)));
end;
$$;

-- Deny by default. Players read their own rows; all writes go through the functions above.
alter table public.catalog enable row level security;
alter table public.player_totals enable row level security;
alter table public.xp_events enable row level security;
alter table public.wallet_events enable row level security;
alter table public.season_results enable row level security;
alter table public.daily_activity enable row level security;
alter table public.proofs enable row level security;

revoke all on public.catalog, public.player_totals, public.xp_events, public.wallet_events,
  public.season_results, public.daily_activity, public.proofs, private.clock
  from public, anon, authenticated, service_role;
grant select on public.catalog, public.player_totals, public.xp_events, public.wallet_events,
  public.season_results, public.daily_activity, public.proofs to authenticated;

-- The goal decides a gold reward, so it now changes only through set_goal.
revoke update (goal) on public.preferences from authenticated;

create policy catalog_read on public.catalog for select to authenticated
  using ((select private.is_admitted()));
create policy totals_read on public.player_totals for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy xp_read on public.xp_events for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy wallet_read on public.wallet_events for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy season_read on public.season_results for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy activity_read on public.daily_activity for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));
create policy proof_read on public.proofs for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admitted()));

revoke all on function private.now(), private.local_now(text), private.rank_name(integer),
  private.create_totals(), private.save_player(public.player_totals), private.lock_player(text),
  private.award_profile(text, boolean, uuid), private.player_json(text), private.phase_of(uuid, uuid),
  private.phase_done(text, uuid, uuid), private.chapter_done(text, uuid, uuid, text),
  private.task_info(uuid, uuid), private.task_result(text, uuid, uuid, integer, boolean, jsonb),
  private.transition(uuid, uuid, boolean, bigint, jsonb, uuid),
  public.complete_task(uuid, uuid, bigint, jsonb, uuid), public.reopen_task(uuid, uuid, bigint, uuid),
  public.set_goal(integer, uuid), public.purchase_item(text, uuid), public.start_season(integer, uuid),
  public.get_player(), public.see_recap(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.complete_task(uuid, uuid, bigint, jsonb, uuid),
  public.reopen_task(uuid, uuid, bigint, uuid), public.set_goal(integer, uuid),
  public.purchase_item(text, uuid), public.start_season(integer, uuid), public.get_player(),
  public.see_recap(integer) to authenticated;

-- 20261217000500_cloud_session.sql
-- B05. No caller-supplied actor. Apply after the graph and reward contracts.
-- get_player checks admission, serializes the player's day rollover and returns authoritative totals.
create function public.bootstrap() returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_player jsonb := public.get_player();
  v_uid text := auth.uid();
  v_result jsonb;
begin
  select jsonb_build_object(
    'profile', jsonb_build_object('user_id', f.user_id, 'display_name', f.display_name,
      'handle', f.handle, 'player_code', f.player_code, 'cat_style', f.cat_style),
    'preferences', jsonb_build_object('goal', p.goal, 'visibility', p.visibility,
      'timezone', p.timezone, 'allow_invites', p.allow_invites, 'show_presence', p.show_presence,
      'settings', p.settings),
    'player', v_player,
    'maps', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category,
          'revision', r.revision, 'role', case when r.owner_id = v_uid then 'owner' else m.role end)
        order by r.updated_at desc, r.id)
      from public.roadmaps as r left join public.roadmap_members as m
        on m.map_id = r.id and m.user_id = v_uid
      where r.owner_id = v_uid or m.user_id = v_uid
    ), '[]'::jsonb))
  into v_result
  from public.profiles as f join public.preferences as p using (user_id)
  where f.user_id = v_uid;
  if v_result is null then raise exception 'FORBIDDEN' using errcode = 'PT403'; end if;
  return v_result;
end;
$$;

-- Compare the pair the editor actually saw. Never let an old tab overwrite another device.
create function public.save_profile(p_expected_handle text, p_expected_name text,
  p_handle text, p_name text, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := private.require_admitted();
  v_result jsonb;
begin
  if p_handle is null or p_handle collate "C" !~ '^[a-z0-9_]{3,24}$'
      or p_name is null or length(btrim(p_name)) not between 1 and 32 then
    perform private.fail('INVALID_PROFILE');
  end if;
  v_result := private.claim_command(p_request_id, 'save_profile',
    jsonb_build_array(p_expected_handle, p_expected_name, p_handle, p_name));
  if v_result is not null then return v_result; end if;
  begin
    update public.profiles set handle = p_handle, display_name = btrim(p_name)
    where user_id = v_uid and handle = p_expected_handle and display_name = p_expected_name;
    if not found then perform private.fail('STALE_VERSION', 'PT409'); end if;
  exception when unique_violation then
    perform private.fail('HANDLE_TAKEN', 'PT409');
  end;
  return private.finish_command(p_request_id, '{"saved":true}'::jsonb);
end;
$$;

revoke all on function public.bootstrap(), public.save_profile(text,text,text,text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.bootstrap(), public.save_profile(text,text,text,text,uuid)
  to authenticated;

-- 20261217000600_security_hardening.sql
-- Security hardening. Every RPC write goes through private.claim_command, so a per-player
-- limit here covers create_map, save_graph, task moves, goals, purchases, seasons and profiles.
-- Amplify Auth rate-limits sign-in separately; the Data API has no per-user limit of its own.

-- One row holds the limit. Only the database owner can change it (for example from the SQL editor).
create table private.limits (
  id boolean primary key default true check (id),
  commands_per_minute integer not null default 60 check (commands_per_minute between 1 and 100000)
);
insert into private.limits default values;
alter table private.limits enable row level security;
revoke all on private.limits from public, anon, authenticated, service_role;

-- Count a player's recent receipts without scanning their whole history.
create index commands_recent on private.commands (user_id, created_at);

-- Same contract as before: a new request ID claims a receipt, a retry with the same payload
-- returns the stored result and a reused ID with another payload is REQUEST_CONFLICT.
-- A new request over the limit is RATE_LIMITED (HTTP 429). Retries never count against it,
-- so a client that lost a response can always read its first result.
create or replace function private.claim_command(p_request_id uuid, p_name text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash text := encode(sha256(convert_to(jsonb_build_array(p_name, p_payload)::text, 'UTF8')), 'hex');
  v_uid text := (select auth.uid());
  v_row private.commands;
begin
  if p_request_id is null then perform private.fail('INVALID_REQUEST'); end if;
  select * into v_row from private.commands as c
  where c.user_id = v_uid and c.request_id = p_request_id;
  if not found then
    if (select count(*) from private.commands as c
        where c.user_id = v_uid and c.created_at > clock_timestamp() - interval '1 minute')
      >= (select l.commands_per_minute from private.limits as l) then
      perform private.fail('RATE_LIMITED', 'PT429');
    end if;
    insert into private.commands (user_id, request_id, payload_hash)
    values (v_uid, p_request_id, v_hash)
    on conflict (user_id, request_id) do nothing;
    if found then return null; end if;
    -- Another session claimed the same ID first. Treat it as a retry.
    select * into v_row from private.commands as c
    where c.user_id = v_uid and c.request_id = p_request_id;
  end if;
  if v_row.payload_hash <> v_hash or v_row.result is null then
    perform private.fail('REQUEST_CONFLICT', 'PT409');
  end if;
  return v_row.result;
end;
$$;

-- 20261220000100_companion_catalog.sql
-- Use the same ten free IDs and upgrade path as the local Cat Studio.
insert into public.catalog (item_id, slot, price) values
  ('Honey','coat',0), ('Pebble','coat',0), ('Tux','coat',0), ('Mocha','coat',0),
  ('Lumi','coat',0), ('Maple','coat',0), ('Onyx','coat',0), ('Mist','coat',0),
  ('Momo','coat',0), ('Pip','coat',0);

alter table public.profiles alter column cat_style set default
  '{"coat":"Honey","collar":"No collar","accessory":"None","effect":"No effect"}'::jsonb;

update public.profiles as p
set cat_style = jsonb_set(p.cat_style, '{coat}', to_jsonb(mapping.new_id))
from (values ('Tuxedo','Tux'), ('Tabby','Pebble'), ('Panda','Pip'), ('Ginger','Honey'))
  as mapping(old_id,new_id)
where p.cat_style->>'coat' = mapping.old_id;

-- Preserve ownership records and historical wallet entries for prior purchases.
delete from public.catalog where slot = 'coat' and item_id in ('Tuxedo','Tabby','Panda','Ginger');
