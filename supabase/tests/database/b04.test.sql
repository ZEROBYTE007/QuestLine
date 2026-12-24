-- B04 · Completion, undo, daily goals, purchases and seasons. Standard TAP output for
-- Supabase and the embedded runner. Expected numbers follow the local rules in src/store.
begin;
select '1..14' as tap;

-- Run as the role under test. A different SQLSTATE or message fails the test.
create function pg_temp.expect_error(statement text, expected text default '42501', message text default null)
returns void language plpgsql security invoker as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected and (message is null or sqlerrm = message) then return; end if;
    raise;
  end;
  raise exception 'Expected % % from %', expected, coalesce(message, ''), statement;
end;
$$;

create function pg_temp.as_user(p_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id)::text, true);
end;
$$;

create function pg_temp.ok(p_condition boolean, p_message text) returns void language plpgsql as $$
begin
  if p_condition is not true then raise exception 'Check failed: %', p_message; end if;
end;
$$;

-- Administrator only. Production leaves private.clock empty.
create function pg_temp.clock(p_at text) returns void language sql as $$
  insert into private.clock (frozen_at) values (p_at::timestamptz)
  on conflict (id) do update set frozen_at = excluded.frozen_at
$$;

-- A and B are approved, C has a login only and D is an approved outsider.
create function pg_temp.id(p_name text) returns uuid language sql immutable as $$
  select (case p_name
    when 'A' then '40000000-0000-4000-8000-000000000001' when 'B' then '40000000-0000-4000-8000-000000000002'
    when 'C' then '40000000-0000-4000-8000-000000000003' when 'D' then '40000000-0000-4000-8000-000000000004'
    when 'M' then '41000000-0000-4000-8000-000000000001'
    when 'P1' then '42000000-0000-4000-8000-000000000001' when 'Q1' then '42000000-0000-4000-8000-000000000002'
    when 'K' then '42000000-0000-4000-8000-000000000003' when 'P2' then '42000000-0000-4000-8000-000000000004'
    when 'Q2' then '42000000-0000-4000-8000-000000000005' when 'Q3' then '42000000-0000-4000-8000-000000000006'
    when 'Q4' then '42000000-0000-4000-8000-000000000007'
    when 'S1' then '43000000-0000-4000-8000-000000000001' when 'S2' then '43000000-0000-4000-8000-000000000002'
    when 'S3' then '43000000-0000-4000-8000-000000000003'
    when 'I1' then '44000000-0000-4000-8000-000000000001' when 'I2' then '44000000-0000-4000-8000-000000000002'
  end)::uuid
$$;

-- P1 splits 100 XP over three steps (34, 33, 33) and leads to a 40 XP quest with a checklist.
-- K is a text-proof boss. P2 leads to a link-proof challenge, an 80 XP quest and an optional
-- 50 XP quest.
create function pg_temp.map() returns jsonb language sql immutable as $$
  select '{
    "id": "41000000-0000-4000-8000-000000000001", "title": "Rewards", "category": "Tech",
    "nodes": [
      {"id": "42000000-0000-4000-8000-000000000001", "kind": "Phase", "title": "Basics",
       "position": {"x": 0, "y": 0}, "xp": 100,
       "steps": [{"id": "43000000-0000-4000-8000-000000000001", "title": "One"},
                 {"id": "43000000-0000-4000-8000-000000000002", "title": "Two"},
                 {"id": "43000000-0000-4000-8000-000000000003", "title": "Three"}]},
      {"id": "42000000-0000-4000-8000-000000000002", "kind": "Quest", "title": "Practice",
       "position": {"x": 0, "y": 100}, "xp": 40,
       "steps": [{"id": "44000000-0000-4000-8000-000000000001", "title": "Plan"},
                 {"id": "44000000-0000-4000-8000-000000000002", "title": "Write"}]},
      {"id": "42000000-0000-4000-8000-000000000003", "kind": "Boss", "title": "Demo",
       "position": {"x": 200, "y": 0}, "xp": 100, "proofType": "text", "steps": []},
      {"id": "42000000-0000-4000-8000-000000000004", "kind": "Phase", "title": "Advanced",
       "position": {"x": 400, "y": 0}, "xp": 0, "steps": []},
      {"id": "42000000-0000-4000-8000-000000000005", "kind": "Quest", "title": "Challenge",
       "position": {"x": 400, "y": 100}, "xp": 60, "challenge": true, "proofType": "link", "steps": []},
      {"id": "42000000-0000-4000-8000-000000000006", "kind": "Quest", "title": "Project",
       "position": {"x": 500, "y": 100}, "xp": 80, "steps": []},
      {"id": "42000000-0000-4000-8000-000000000007", "kind": "Quest", "title": "Extra",
       "position": {"x": 600, "y": 100}, "xp": 50, "optional": true, "steps": []}
    ],
    "edges": [
      {"id": "e1", "source": "42000000-0000-4000-8000-000000000001", "target": "42000000-0000-4000-8000-000000000002"},
      {"id": "e2", "source": "42000000-0000-4000-8000-000000000001", "target": "42000000-0000-4000-8000-000000000003"},
      {"id": "e3", "source": "42000000-0000-4000-8000-000000000004", "target": "42000000-0000-4000-8000-000000000005"},
      {"id": "e4", "source": "42000000-0000-4000-8000-000000000004", "target": "42000000-0000-4000-8000-000000000006"},
      {"id": "e5", "source": "42000000-0000-4000-8000-000000000004", "target": "42000000-0000-4000-8000-000000000007"}
    ]
  }'::jsonb
$$;

-- The current player's commands, sending the version they last saw.
create function pg_temp.version(p_task text) returns bigint language sql stable as $$
  select coalesce((select t.version from public.task_progress as t
    where t.user_id = auth.uid() and t.task_id = pg_temp.id(p_task)), 0)
$$;
create function pg_temp.complete(p_task text, p_proof jsonb default null) returns jsonb language sql as $$
  select public.complete_task(pg_temp.id('M'), pg_temp.id(p_task), pg_temp.version(p_task), p_proof, gen_random_uuid())
$$;
create function pg_temp.reopen(p_task text) returns jsonb language sql as $$
  select public.reopen_task(pg_temp.id('M'), pg_temp.id(p_task), pg_temp.version(p_task), gen_random_uuid())
$$;
create function pg_temp.me() returns public.player_totals language sql stable as $$
  select * from public.player_totals as t where t.user_id = auth.uid()
$$;

select pg_temp.clock('2027-01-10 12:00+00');
insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002'),
  ('40000000-0000-4000-8000-000000000003'), ('40000000-0000-4000-8000-000000000004');
select private.set_beta_admission('40000000-0000-4000-8000-000000000001', true, 'B04 test A');
select private.set_beta_admission('40000000-0000-4000-8000-000000000002', true, 'B04 test B');
select private.set_beta_admission('40000000-0000-4000-8000-000000000004', true, 'B04 test D');
do $$
begin
  perform pg_temp.ok((select count(*) from public.player_totals
      where user_id in (pg_temp.id('A'), pg_temp.id('B'), pg_temp.id('D'))) = 3
    and not exists (select from public.player_totals where user_id = pg_temp.id('C')),
    'Only approved players get totals');
  perform pg_temp.ok(exists (select from public.player_totals where user_id = pg_temp.id('A')
      and last_day = '2027-01-10' and season_number = 1 and season_day = 1 and daily_xp = 0
      and coins = 0 and badges = '{Explorer}'), 'Fresh totals start on the local day');
end;
$$;
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-000000000001');
select public.create_map(pg_temp.map(), '{}', '45000000-0000-4000-8000-000000000001');
reset role;
select private.add_map_member('41000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'player');
select 'ok 1 - Approval provisions totals on the player''s local day' as tap;

set local role anon;
select pg_temp.expect_error('select * from public.player_totals');
select pg_temp.expect_error('select * from public.catalog');
select pg_temp.expect_error('select public.get_player()');
reset role;
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-000000000003');
select pg_temp.expect_error('select public.get_player()', 'PT403', 'FORBIDDEN');
select pg_temp.expect_error($q$select pg_temp.complete('S1')$q$, 'PT403', 'FORBIDDEN');
select pg_temp.expect_error($q$select public.purchase_item('Glasses', gen_random_uuid())$q$, 'PT403', 'FORBIDDEN');
do $$
begin
  perform pg_temp.ok(not exists (select from public.catalog) and not exists (select from public.player_totals),
    'A login alone reads nothing');
end;
$$;
select pg_temp.as_user('40000000-0000-4000-8000-000000000004');
select pg_temp.expect_error($q$select pg_temp.complete('S1')$q$, 'PT404', 'NOT_FOUND');
select pg_temp.expect_error($q$select pg_temp.reopen('S1')$q$, 'PT404', 'NOT_FOUND');
do $$
begin
  perform pg_temp.ok((select count(*) from public.player_totals) = 1 and (select count(*) from public.catalog) = 20
    and (select count(*) from public.catalog where slot = 'coat') = 10
    and (select count(*) from public.catalog where slot = 'coat' and price = 0
      and item_id in ('Honey','Pebble','Tux','Mocha','Lumi','Maple','Onyx','Mist','Momo','Pip')) = 10,
    'An outsider sees only their own totals and the catalog');
end;
$$;
select 'ok 2 - Guests, logins and outsiders cannot complete tasks or read rewards' as tap;

select pg_temp.as_user('40000000-0000-4000-8000-000000000001');
do $$
declare
  v_sql text;
begin
  foreach v_sql in array array[
    'update public.player_totals set coins = 9999',
    'delete from public.player_totals',
    $q$insert into public.xp_events (user_id, map_id, task_id, season_number, local_day, delta, reason, request_id)
       values (auth.uid(), gen_random_uuid(), gen_random_uuid(), 1, current_date, 500, 'complete', gen_random_uuid())$q$,
    'delete from public.xp_events',
    $q$insert into public.wallet_events (user_id, amount, reason, label, source_key, local_day)
       values (auth.uid(), 1000, 'goal', 'Free', 'free', current_date)$q$,
    $q$insert into public.task_progress (user_id, map_id, task_id, done, completed_at)
       values (auth.uid(), pg_temp.id('M'), pg_temp.id('S1'), true, now())$q$,
    $q$insert into public.daily_activity (user_id, local_day, xp, tasks) values (auth.uid(), current_date, 500, 9)$q$,
    $q$insert into public.season_results (user_id, number, xp, peak, rank, tasks, bosses, gold, ended_on)
       values (auth.uid(), 9, 1, 1, 'Apex', 1, 1, 1, current_date)$q$,
    'delete from public.proofs',
    'update public.catalog set price = 0',
    'update public.preferences set goal = 100',
    $q$update public.profiles set cat_style = '{"coat":"Ginger"}'$q$,
    'insert into private.clock (frozen_at) values (now())',
    'select private.lock_player(auth.uid())',
    'select private.award_profile(auth.uid(), true, gen_random_uuid())',
    $q$select private.transition(pg_temp.id('M'), pg_temp.id('S1'), true, 0, null, gen_random_uuid())$q$]
  loop
    perform pg_temp.expect_error(v_sql);
  end loop;
end;
$$;
select 'ok 3 - Players cannot write XP, gold, progress, prices, the goal or the clock directly' as tap;

do $$
declare
  r jsonb;
begin
  r := pg_temp.complete('S1');
  perform pg_temp.ok((r ->> 'xp')::int = 34 and (r ->> 'done')::boolean and (r ->> 'version')::int = 1
    and r ->> 'current' = pg_temp.id('P1')::text, 'The first step takes the remainder of the phase XP');
  r := pg_temp.complete('S2');
  perform pg_temp.ok((r ->> 'xp')::int = 33, 'The second step earns 33 XP');
  perform pg_temp.ok((pg_temp.me()).daily_xp = 67 and (pg_temp.me()).season_xp = 67
    and (pg_temp.me()).lifetime_xp = 67 and (pg_temp.me()).streak = 1 and (pg_temp.me()).season_tasks = 2
    and (pg_temp.me()).stats ->> 'Tech' = '67', 'Totals follow the awards');
  perform pg_temp.ok(exists (select from public.daily_activity where local_day = '2027-01-10' and xp = 67 and tasks = 2)
    and (select count(*) from public.xp_events where reason = 'complete' and local_day = '2027-01-10') = 2,
    'The heatmap and the ledger record both completions');
end;
$$;
select pg_temp.as_user('40000000-0000-4000-8000-000000000002');
do $$
declare
  r jsonb;
begin
  perform pg_temp.ok((pg_temp.me()).lifetime_xp = 0 and not exists (select from public.task_progress)
    and not exists (select from public.xp_events), 'A shared map shares no progress');
  r := pg_temp.complete('S1');
  perform pg_temp.ok((r ->> 'xp')::int = 34 and (r #>> '{player,lifetimeXp}')::int = 34,
    'B earns the same step on their own totals');
end;
$$;
select 'ok 4 - Phase steps split the phase XP and each player earns on their own totals' as tap;

select pg_temp.as_user('40000000-0000-4000-8000-000000000001');
do $$
declare
  q constant uuid := '45000000-0000-4000-8000-000000000010';
  first jsonb;
  again jsonb;
begin
  first := public.complete_task(pg_temp.id('M'), pg_temp.id('S3'), 0, null, q);
  again := public.complete_task(pg_temp.id('M'), pg_temp.id('S3'), 0, null, q);
  perform pg_temp.ok(again = first and (first ->> 'xp')::int = 33, 'A retry returns the first result');
  again := public.complete_task(pg_temp.id('M'), pg_temp.id('S3'), 0, null, gen_random_uuid());
  perform pg_temp.ok((again ->> 'xp')::int = 0 and (again ->> 'version')::int = 1,
    'The same change under a new request ID awards nothing');
  perform pg_temp.expect_error(format('select public.reopen_task(%L, %L, 0, gen_random_uuid())',
    pg_temp.id('M'), pg_temp.id('S3')), 'PT409', 'STALE_VERSION');
  perform pg_temp.expect_error(format('select public.reopen_task(%L, %L, 1, %L)',
    pg_temp.id('M'), pg_temp.id('S3'), q), 'PT409', 'REQUEST_CONFLICT');
  perform pg_temp.expect_error(format('select public.complete_task(%L, %L, 0, null, null)',
    pg_temp.id('M'), pg_temp.id('Q1')), 'PT422', 'INVALID_REQUEST');
  perform pg_temp.ok((pg_temp.me()).daily_xp = 100 and (select count(*) from public.xp_events) = 3,
    'Rejected calls change nothing');
end;
$$;
select 'ok 5 - Retries return the first result, duplicates award nothing and stale versions fail' as tap;

do $$
declare
  r jsonb;
begin
  insert into public.item_checks (map_id, item_id, checked) values (pg_temp.id('M'), pg_temp.id('I1'), true);
  r := pg_temp.complete('Q1');
  perform pg_temp.ok((r ->> 'xp')::int = 40 and r ->> 'current' = pg_temp.id('K')::text,
    'Finishing the phase moves the cat to the next open chapter');
  perform pg_temp.ok((select count(*) from public.item_checks where checked) = 2, 'Completion ticks the checklist');
  r := pg_temp.reopen('Q1');
  perform pg_temp.ok((r ->> 'xp')::int = -40 and not (r ->> 'done')::boolean
    and r ->> 'current' = pg_temp.id('P1')::text, 'A same-day undo reverses the award and the cat');
  perform pg_temp.ok((select checked from public.item_checks where item_id = pg_temp.id('I1'))
    and not (select checked from public.item_checks where item_id = pg_temp.id('I2')),
    'Undo restores the checklist from before the completion');
  perform pg_temp.ok((pg_temp.me()).daily_xp = 100 and (pg_temp.me()).lifetime_xp = 100
    and (pg_temp.me()).season_tasks = 3 and (pg_temp.me()).streak = 1, 'Totals return to their earlier values');
  perform pg_temp.ok(exists (select from public.xp_events as u join public.xp_events as c on c.id = u.reverses_id
      where u.reason = 'reopen' and u.delta = -40 and c.delta = 40 and c.task_id = pg_temp.id('Q1'))
    and exists (select from public.daily_activity where local_day = '2027-01-10' and xp = 100 and tasks = 3),
    'The reversal is linked to its award and the heatmap follows');
end;
$$;
select 'ok 6 - Completing a quest ticks its checklist and a same-day undo restores everything' as tap;

do $$
declare
  r jsonb;
begin
  perform pg_temp.expect_error($q$select pg_temp.complete('K')$q$, 'PT422', 'PROOF_REQUIRED');
  perform pg_temp.expect_error($q$select pg_temp.complete('K', '{"link": "https://example.org/demo"}')$q$,
    'PT422', 'INVALID_PROOF');
  perform pg_temp.expect_error($q$select pg_temp.complete('K', '{"detail": "Done", "image": "x"}')$q$,
    'PT422', 'INVALID_PROOF');
  perform pg_temp.expect_error($q$select pg_temp.complete('K', '{"detail": "Done", "link": "javascript:alert(1)"}')$q$,
    'PT422', 'INVALID_PROOF');
  perform pg_temp.expect_error($q$select pg_temp.complete('Q2', '{"detail": "Done"}')$q$, 'PT422', 'INVALID_PROOF');
  r := pg_temp.complete('K', '{"detail": "Recorded the demo"}');
  perform pg_temp.ok((r ->> 'xp')::int = 100 and r ->> 'current' = pg_temp.id('K')::text
    and r -> 'badges' = '["Quest Master"]', 'A proven boss awards XP and the Quest Master title');
  perform pg_temp.ok(exists (select from public.proofs where task_id = pg_temp.id('K')
      and detail = 'Recorded the demo' and gain = 100)
    and (pg_temp.me()).season_bosses = 1 and (pg_temp.me()).daily_xp = 200, 'The proof and boss count are saved');
end;
$$;
select pg_temp.as_user('40000000-0000-4000-8000-000000000002');
do $$
begin
  perform pg_temp.ok(not exists (select from public.proofs) and not exists (select from public.player_totals
      where user_id <> auth.uid()) and not exists (select from public.xp_events where user_id <> auth.uid()),
    'B cannot read A''s proof, totals or ledger');
end;
$$;
select 'ok 7 - Bosses and challenges need a valid proof of the required type' as tap;

select pg_temp.as_user('40000000-0000-4000-8000-000000000001');
do $$
declare
  r jsonb;
begin
  perform pg_temp.expect_error('select public.set_goal(300, gen_random_uuid())', 'PT422', 'INVALID_GOAL');
  r := public.set_goal(100, gen_random_uuid());
  perform pg_temp.ok((r ->> 'gold')::int = 50 and (r #>> '{player,coins}')::int = 50
    and (r #>> '{player,goalDays}')::int = 1 and (r #>> '{player,goal}')::int = 100,
    'Lowering the goal below today''s XP pays the goal at once');
  r := public.set_goal(250, gen_random_uuid());
  perform pg_temp.ok((r ->> 'gold')::int = 0, 'Raising the goal takes nothing back');
  r := public.set_goal(100, gen_random_uuid());
  perform pg_temp.ok((r ->> 'gold')::int = 0
    and (select count(*) from public.wallet_events where source_key = 'goal:2027-01-10') = 1,
    'A goal day pays once');
end;
$$;
select 'ok 8 - The daily goal changes only through set_goal and pays once per day' as tap;

reset role;
update public.player_totals set daily_xp = 480 where user_id = '40000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-000000000001');
do $$
declare
  r jsonb;
begin
  r := pg_temp.complete('Q1');
  perform pg_temp.ok((r ->> 'xp')::int = 20 and (r #>> '{player,daily}')::int = 500,
    'At 480 daily XP a 40 XP quest awards 20');
  r := pg_temp.complete('Q3');
  perform pg_temp.ok((r ->> 'xp')::int = 0 and (r ->> 'done')::boolean
    and exists (select from public.xp_events where task_id = pg_temp.id('Q3') and delta = 0),
    'At the cap a completion still records the task and a zero award');
  r := pg_temp.reopen('Q1');
  perform pg_temp.ok((r ->> 'xp')::int = -20 and (r #>> '{player,daily}')::int = 480
    and (r #>> '{player,coins}')::int = 50, 'Undo reverses 20 XP and claimed gold stays claimed');
end;
$$;
select 'ok 9 - The 500 XP daily cap matches the handoff''s worked example' as tap;

reset role;
update public.player_totals set streak = 7, goal_days = 6 where user_id = '40000000-0000-4000-8000-000000000001';
select pg_temp.clock('2027-01-11 12:00+00');
set local role authenticated;
select pg_temp.as_user('40000000-0000-4000-8000-000000000001');
do $$
declare
  r jsonb;
begin
  r := pg_temp.reopen('K');
  perform pg_temp.ok((r ->> 'xp')::int = 0 and (r ->> 'review')::boolean and not (r ->> 'done')::boolean
    and (pg_temp.me()).lifetime_xp = 200 and (pg_temp.me()).season_bosses = 1,
    'Reopening yesterday''s award keeps its XP');
  r := pg_temp.complete('K');
  perform pg_temp.ok((r ->> 'xp')::int = 0 and (r ->> 'review')::boolean and (r ->> 'done')::boolean
    and (select count(*) from public.xp_events where task_id = pg_temp.id('K')) = 1
    and (select count(*) from public.proofs) = 1, 'Redoing banked work needs no proof and earns nothing');
  r := pg_temp.complete('Q4');
  perform pg_temp.ok((r ->> 'xp')::int = 63 and (r #>> '{player,streak}')::int = 8,
    'A seven-day streak multiplies 50 XP by 1.25 and rounds to 63');
  r := pg_temp.complete('Q1');
  perform pg_temp.ok((r ->> 'xp')::int = 50 and (r ->> 'gold')::int = 150
    and (r #>> '{player,goalDays}')::int = 7 and (r #>> '{player,coins}')::int = 200
    and exists (select from public.wallet_events where source_key = 'goal:2027-01-11' and amount = 150
      and label = 'Daily goal + 7-goal bonus'), 'The seventh goal day pays the 100 gold bonus');
  perform pg_temp.reopen('Q1');
  perform pg_temp.reopen('Q4');
  perform pg_temp.ok((pg_temp.me()).daily_xp = 0 and (pg_temp.me()).streak = 7 and (pg_temp.me()).idle_days = 1
    and (pg_temp.me()).coins = 200 and 'Consistent Learner' = any((pg_temp.me()).badges),
    'Undoing the whole day restores the streak and idle days but keeps gold and titles');
end;
$$;
select 'ok 10 - Earlier awards are banked, streaks multiply and the seventh goal pays a bonus' as tap;

reset role;
select pg_temp.clock('2027-01-14 12:00+00');
set local role authenticated;
do $$
declare
  r jsonb := public.get_player();
begin
  perform pg_temp.ok((r ->> 'streak')::int = 0 and (r ->> 'idleDays')::int = 4 and (r ->> 'day')::int = 5
    and (r ->> 'daily')::int = 0, 'Missed days reset the streak and count as idle');
  perform pg_temp.expect_error('select public.start_season(1, gen_random_uuid())', 'PT409', 'SEASON_NOT_OVER');
end;
$$;
reset role;
select pg_temp.clock('2027-04-09 12:00+00');
set local role authenticated;
do $$
declare
  q constant uuid := '45000000-0000-4000-8000-000000000020';
  r jsonb := public.get_player();
  first jsonb;
begin
  perform pg_temp.ok((r ->> 'day')::int = 90 and (r ->> 'recapDue')::int = 1, 'Day 90 is playable and due a recap');
  r := pg_temp.complete('Q2', '{"link": "https://example.org/challenge"}');
  perform pg_temp.ok((r ->> 'xp')::int = 60, 'A challenge with a link proof completes on day 90');
  perform pg_temp.expect_error('select public.start_season(2, gen_random_uuid())', 'PT409', 'STALE_VERSION');
  first := public.start_season(1, q);
  perform pg_temp.ok(public.start_season(1, q) = first, 'A retried season start returns its first result');
  perform pg_temp.expect_error('select public.start_season(1, gen_random_uuid())', 'PT409', 'STALE_VERSION');
  r := public.get_player();
  perform pg_temp.ok((r ->> 'seasonNumber')::int = 2 and (r ->> 'day')::int = 1 and (r ->> 'xp')::int = 0
    and (r ->> 'lifetimeXp')::int = 260 and (r ->> 'level')::int = 1 and (r ->> 'coins')::int = 200
    and (r ->> 'daily')::int = 60 and (r ->> 'recapSeenThrough')::int = 1 and r ->> 'recapDue' is null,
    'The new season keeps level, gold and today''s cap');
  perform pg_temp.ok(jsonb_array_length(r -> 'history') = 1 and (r #>> '{history,0,number}')::int = 1
    and (r #>> '{history,0,xp}')::int = 260 and (r #>> '{history,0,peak}')::int = 313
    and r #>> '{history,0,rank}' = 'Bronze II' and (r #>> '{history,0,bosses}')::int = 2,
    'Season 1 is archived once with its final rank and peak');
  r := pg_temp.reopen('Q2');
  perform pg_temp.ok((r ->> 'xp')::int = 0 and (r ->> 'review')::boolean, 'Last season''s award is practice only');
end;
$$;
reset role;
select pg_temp.clock('2027-10-26 12:00+00');
set local role authenticated;
do $$
declare
  r jsonb := public.get_player();
begin
  perform pg_temp.ok((r ->> 'seasonNumber')::int = 4 and (r ->> 'day')::int = 21
    and jsonb_array_length(r -> 'history') = 2 and (r #>> '{history,0,number}')::int = 2
    and (r ->> 'recapDue')::int = 2, 'A long absence archives the open season only, never the skipped one');
  r := public.see_recap(2);
  perform pg_temp.ok((r ->> 'recapSeenThrough')::int = 2 and public.get_player() ->> 'recapDue' is null,
    'Seeing the recap clears it');
end;
$$;
select 'ok 11 - Days roll over, day 90 stays playable and seasons start exactly once' as tap;

do $$
declare
  r jsonb;
begin
  perform pg_temp.expect_error($q$select public.purchase_item('Crown', gen_random_uuid())$q$, 'PT409', 'INSUFFICIENT_GOLD');
  perform pg_temp.expect_error($q$select public.purchase_item('Laser', gen_random_uuid())$q$, 'PT422', 'UNKNOWN_ITEM');
  r := public.purchase_item('Glasses', gen_random_uuid());
  perform pg_temp.ok((r ->> 'cost')::int = 150 and (r #>> '{player,coins}')::int = 50
    and r #> '{player,owned}' = '["Glasses"]' and r #>> '{player,outfit,accessory}' = 'Glasses',
    'Buying charges the price and wears the item');
  r := public.purchase_item('None', gen_random_uuid());
  r := public.purchase_item('Glasses', gen_random_uuid());
  perform pg_temp.ok((r ->> 'cost')::int = 0 and (r #>> '{player,coins}')::int = 50, 'Owned items are free to wear again');
  r := public.purchase_item('Sage', gen_random_uuid());
  perform pg_temp.ok((r ->> 'cost')::int = 0 and r #> '{player,owned}' = '["Glasses"]'
    and r #>> '{player,outfit,collar}' = 'Sage', 'Free items are worn without a purchase');
  perform pg_temp.ok((select count(*) from public.wallet_events where reason = 'purchase') = 1, 'One purchase recorded');
end;
$$;
select 'ok 12 - Purchases charge once, need enough gold and dress the cat' as tap;

do $$
begin
  update public.map_progress set paused = true where map_id = pg_temp.id('M');
  perform pg_temp.expect_error($q$select pg_temp.reopen('S1')$q$, 'PT409', 'MAP_LOCKED');
  update public.map_progress set paused = false, started_on = '2028-01-01' where map_id = pg_temp.id('M');
  perform pg_temp.expect_error($q$select pg_temp.complete('Q1')$q$, 'PT409', 'MAP_LOCKED');
  update public.map_progress set started_on = null where map_id = pg_temp.id('M');
  perform public.save_graph(pg_temp.id('M'), 1, jsonb_set(jsonb_set(pg_temp.map(), '{nodes}',
      (select jsonb_agg(n) from jsonb_array_elements(pg_temp.map() -> 'nodes') as n where n ->> 'id' <> pg_temp.id('Q3')::text)),
    '{edges}', (select jsonb_agg(e) from jsonb_array_elements(pg_temp.map() -> 'edges') as e where e ->> 'id' <> 'e4')),
    gen_random_uuid());
  perform pg_temp.expect_error(format('select public.reopen_task(%L, %L, 1, gen_random_uuid())',
    pg_temp.id('M'), pg_temp.id('Q3')), 'PT404', 'NOT_FOUND');
  perform pg_temp.ok(exists (select from public.xp_events where task_id = pg_temp.id('Q3')),
    'Retiring content keeps the award history');
end;
$$;
select 'ok 13 - Paused, future and retired work cannot change rewards' as tap;

do $$
begin
  perform pg_temp.ok((pg_temp.me()).lifetime_xp = (select sum(delta) from public.xp_events)
    and (pg_temp.me()).coins = (select sum(amount) from public.wallet_events)
    and (pg_temp.me()).season_xp = (select coalesce(sum(delta), 0) from public.xp_events
      where season_number = (pg_temp.me()).season_number), 'The ledgers explain the cached totals');
end;
$$;
select pg_temp.as_user('40000000-0000-4000-8000-000000000002');
do $$
declare
  r jsonb := public.get_player();
begin
  -- Totals roll forward lazily, on the player's next command or read.
  perform pg_temp.ok((r ->> 'lifetimeXp')::int = 34 and (r ->> 'coins')::int = 0
    and (r ->> 'seasonNumber')::int = 4 and (r ->> 'day')::int = 20, 'B kept their own totals and calendar');
end;
$$;
reset role;
-- Each award can be reversed only once, even by the administrator.
select pg_temp.expect_error($q$insert into public.xp_events (user_id, map_id, task_id, season_number, local_day,
  delta, reason, reverses_id, request_id)
  select user_id, map_id, task_id, season_number, local_day, -delta, 'reopen', id, gen_random_uuid()
  from public.xp_events where task_id = '42000000-0000-4000-8000-000000000002' and delta = 40$q$, '23505');
delete from auth.users where id = '40000000-0000-4000-8000-000000000001';
do $$
declare
  a constant uuid := pg_temp.id('A');
begin
  perform pg_temp.ok(not exists (select from public.player_totals where user_id = a)
    and not exists (select from public.xp_events where user_id = a)
    and not exists (select from public.wallet_events where user_id = a)
    and not exists (select from public.proofs where user_id = a)
    and not exists (select from public.season_results where user_id = a)
    and not exists (select from public.daily_activity where user_id = a), 'Deleting A removes their rewards');
  perform pg_temp.ok(exists (select from public.xp_events where user_id = pg_temp.id('B')),
    'B keeps their award history after the shared map is removed');
end;
$$;
select 'ok 14 - Ledgers reconcile, players stay separate and account deletion cleans up' as tap;
rollback;
