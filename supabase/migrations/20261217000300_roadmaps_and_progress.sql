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
  owner_id uuid not null references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null,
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
  user_id uuid not null default auth.uid(),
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
  user_id uuid not null default auth.uid(),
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

create function private.require_admitted() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then perform private.fail('SIGN_IN_REQUIRED', 'PT401'); end if;
  if not private.is_admitted() then perform private.fail('FORBIDDEN', 'PT403'); end if;
  return v_uid;
end;
$$;

-- Request receipts. A retry with the same ID and input returns the first result. The same ID
-- with different input is a conflict. Concurrent duplicates wait on the primary key.
create table private.commands (
  user_id uuid not null references auth.users(id) on delete cascade,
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := (select auth.uid());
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
create function private.add_map_member(p_map_id uuid, p_user_id uuid, p_role text) returns void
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
  private.add_map_member(uuid, uuid, text),
  public.create_map(jsonb, jsonb, uuid), public.save_graph(uuid, bigint, jsonb, uuid), public.get_map(uuid)
  from public, anon, authenticated, service_role;
-- Policies and get_map call map_role as the player. Constraints call the pure checks.
grant execute on function private.map_role(uuid), private.is_link(text), private.links_valid(text[]),
  private.is_point(jsonb) to authenticated;
grant execute on function public.create_map(jsonb, jsonb, uuid), public.save_graph(uuid, bigint, jsonb, uuid),
  public.get_map(uuid) to authenticated;
