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
create function private.local_now(p_user_id uuid) returns timestamp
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
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null references public.profiles(user_id) on delete cascade,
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
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  local_day date not null,
  xp integer not null check (xp >= 0),
  tasks integer not null check (tasks >= 0),
  primary key (user_id, local_day)
);

-- Text and link proofs for bosses and challenges. Image proofs need private Storage (B06).
create table public.proofs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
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
create function private.lock_player(p_user_id uuid) returns public.player_totals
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
create function private.award_profile(p_user_id uuid, p_completed boolean, p_request_id uuid) returns jsonb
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

create function private.player_json(p_user_id uuid) returns jsonb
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
create function private.phase_done(p_user_id uuid, p_map_id uuid, p_phase_id uuid) returns boolean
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

create function private.chapter_done(p_user_id uuid, p_map_id uuid, p_node_id uuid, p_kind text) returns boolean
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

create function private.task_result(p_user_id uuid, p_map_id uuid, p_task_id uuid, p_delta integer,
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := private.require_admitted();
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
  v_uid uuid := private.require_admitted();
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

revoke all on function private.now(), private.local_now(uuid), private.rank_name(integer),
  private.create_totals(), private.save_player(public.player_totals), private.lock_player(uuid),
  private.award_profile(uuid, boolean, uuid), private.player_json(uuid), private.phase_of(uuid, uuid),
  private.phase_done(uuid, uuid, uuid), private.chapter_done(uuid, uuid, uuid, text),
  private.task_info(uuid, uuid), private.task_result(uuid, uuid, uuid, integer, boolean, jsonb),
  private.transition(uuid, uuid, boolean, bigint, jsonb, uuid),
  public.complete_task(uuid, uuid, bigint, jsonb, uuid), public.reopen_task(uuid, uuid, bigint, uuid),
  public.set_goal(integer, uuid), public.purchase_item(text, uuid), public.start_season(integer, uuid),
  public.get_player(), public.see_recap(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.complete_task(uuid, uuid, bigint, jsonb, uuid),
  public.reopen_task(uuid, uuid, bigint, uuid), public.set_goal(integer, uuid),
  public.purchase_item(text, uuid), public.start_season(integer, uuid), public.get_player(),
  public.see_recap(integer) to authenticated;
