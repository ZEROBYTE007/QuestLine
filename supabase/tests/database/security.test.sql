-- Whole-schema security invariants. A new table, function or grant must be added to the
-- allowlists below on purpose, in the same change that adds its policies and tests.
begin;
select '1..9' as tap;
create function pg_temp.reject(statement text, expected text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected or sqlerrm = expected then return; end if;
    raise;
  end;
  raise exception 'Expected %', expected;
end;
$$;
create function pg_temp.act(subject text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', subject, true);
  perform set_config('request.jwt.claims', json_build_object('sub', subject)::text, true);
end;
$$;
create function pg_temp.same(label text, actual text, expected text) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '% changed', label using detail = 'actual: ' || coalesce(actual, '(none)');
  end if;
end;
$$;

do $$
declare v text;
begin
  select string_agg(n.nspname || '.' || c.relname, ',' order by n.nspname || '.' || c.relname collate "C") into v
  from pg_class as c join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity;
  perform pg_temp.same('Tables without row-level security', v, null);
  select string_agg(n.nspname || '.' || c.relname, ',' order by n.nspname || '.' || c.relname collate "C") into v
  from pg_class as c join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('v', 'm', 'f');
  perform pg_temp.same('Views and foreign tables', v, null);
  select string_agg(r.rolname || ':' || n.nspname || '.' || c.relname, ',' order by r.rolname || ':' || n.nspname || '.' || c.relname collate "C") into v
  from pg_class as c join pg_namespace as n on n.oid = c.relnamespace cross join pg_roles as r
  where n.nspname in ('public', 'private') and c.relkind = 'S'
    and r.rolname in ('anon', 'authenticated', 'service_role')
    and has_sequence_privilege(r.oid, c.oid, 'usage, select, update');
  perform pg_temp.same('Sequence grants', v, null);
end;
$$;
select 'ok 1 - Every table has row-level security and nothing bypasses it' as tap;

do $$
declare v text;
begin
  select string_agg(grantee || ':' || table_schema || '.' || table_name || ':' || privilege_type, ','
    order by grantee::text collate "C", table_schema::text collate "C", table_name::text collate "C", privilege_type::text collate "C") into v
  from information_schema.role_table_grants
  where grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')
    and table_schema in ('public', 'private');
  perform pg_temp.same('Table grants', v,
    'authenticated:public.catalog:SELECT,authenticated:public.daily_activity:SELECT,'
    'authenticated:public.edges:SELECT,authenticated:public.item_checks:DELETE,'
    'authenticated:public.item_checks:SELECT,authenticated:public.map_progress:SELECT,'
    'authenticated:public.node_steps:SELECT,authenticated:public.nodes:SELECT,'
    'authenticated:public.player_totals:SELECT,authenticated:public.preferences:SELECT,'
    'authenticated:public.profiles:SELECT,authenticated:public.proofs:SELECT,'
    'authenticated:public.roadmap_members:SELECT,authenticated:public.roadmaps:SELECT,'
    'authenticated:public.season_results:SELECT,authenticated:public.task_plans:DELETE,'
    'authenticated:public.task_plans:SELECT,authenticated:public.task_progress:SELECT,'
    'authenticated:public.wallet_events:SELECT,authenticated:public.xp_events:SELECT');
end;
$$;
select 'ok 2 - Guests and the service role hold no table grants; players may only read' as tap;

do $$
declare v text;
begin
  select string_agg(grantee || ':' || table_name || '.' || column_name || ':' || privilege_type, ','
    order by grantee::text collate "C", table_name::text collate "C", column_name::text collate "C", privilege_type::text collate "C") into v
  from information_schema.column_privileges
  where grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')
    and table_schema in ('public', 'private') and privilege_type <> 'SELECT';
  perform pg_temp.same('Column write grants', v,
    'authenticated:item_checks.checked:INSERT,authenticated:item_checks.checked:UPDATE,'
    'authenticated:item_checks.item_id:INSERT,authenticated:item_checks.map_id:INSERT,'
    'authenticated:map_progress.archived_at:UPDATE,authenticated:map_progress.paused:UPDATE,'
    'authenticated:map_progress.started_on:UPDATE,'
    'authenticated:preferences.allow_invites:UPDATE,authenticated:preferences.settings:UPDATE,'
    'authenticated:preferences.show_presence:UPDATE,authenticated:preferences.visibility:UPDATE,'
    'authenticated:profiles.display_name:UPDATE,authenticated:profiles.handle:UPDATE,'
    'authenticated:task_plans.due_on:INSERT,authenticated:task_plans.due_on:UPDATE,'
    'authenticated:task_plans.map_id:INSERT,authenticated:task_plans.notes:INSERT,'
    'authenticated:task_plans.notes:UPDATE,authenticated:task_plans.source:INSERT,'
    'authenticated:task_plans.source:UPDATE,authenticated:task_plans.target_id:INSERT');
end;
$$;
select 'ok 3 - Direct writes are limited to a player''s own settings, checks and plans' as tap;

do $$
declare v text;
begin
  select string_agg(tablename || '.' || policyname, ',' order by tablename || '.' || policyname collate "C") into v
  from pg_policies
  where schemaname in ('public', 'private') and roles <> array['authenticated']::name[];
  perform pg_temp.same('Policies open to other roles', v, null);
end;
$$;
select 'ok 4 - Every policy applies to signed-in players only' as tap;

do $$
declare v text;
begin
  select string_agg(n.nspname || '.' || p.proname, ',' order by n.nspname || '.' || p.proname collate "C") into v
  from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
    and not coalesce('search_path=""' = any(p.proconfig), false);
  perform pg_temp.same('Functions without an empty search_path', v, null);
end;
$$;
select 'ok 5 - Every function pins an empty search_path' as tap;

do $$
declare v text;
begin
  select string_agg(r.rolname || ':' || n.nspname || '.' || p.proname, ',' order by r.rolname || ':' || n.nspname || '.' || p.proname collate "C") into v
  from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
  cross join pg_roles as r
  where n.nspname in ('public', 'private') and r.rolname in ('anon', 'authenticated', 'service_role')
    and has_function_privilege(r.oid, p.oid, 'execute');
  perform pg_temp.same('Callable functions', v,
    'authenticated:private.is_admitted,authenticated:private.is_link,authenticated:private.is_point,'
    'authenticated:private.links_valid,authenticated:private.map_role,'
    'authenticated:public.bootstrap,authenticated:public.complete_task,'
    'authenticated:public.create_map,authenticated:public.get_map,authenticated:public.get_player,'
    'authenticated:public.purchase_item,authenticated:public.reopen_task,'
    'authenticated:public.save_graph,authenticated:public.save_profile,'
    'authenticated:public.see_recap,authenticated:public.set_goal,authenticated:public.start_season');
  if has_schema_privilege('anon', 'private', 'usage') then
    raise exception 'Guests can use the private schema';
  end if;
end;
$$;
select 'ok 6 - Guests call nothing; admin and internal functions are not callable from the API' as tap;

do $$
begin
  if exists (select 1 from private.clock) then raise exception 'The test clock is set'; end if;
  perform pg_temp.same('Command limit', (select commands_per_minute::text from private.limits), '60');
end;
$$;
select 'ok 7 - A fresh database runs on real time with the default command limit' as tap;

insert into auth.users(id, is_anonymous) values
  ('56000000-0000-4000-8000-000000000001', false),
  ('56000000-0000-4000-8000-000000000002', false);
select private.set_beta_admission('56000000-0000-4000-8000-000000000001', true, 'Security A');
select private.set_beta_admission('56000000-0000-4000-8000-000000000002', true, 'Security B');

set local role authenticated;
select pg_temp.act('56000000-0000-4000-8000-000000000001');
select pg_temp.reject('select * from private.limits', '42501');
select pg_temp.reject('update private.limits set commands_per_minute = 100000', '42501');
select pg_temp.reject('select * from private.commands', '42501');
select public.set_goal(250, ('56100000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid)
from generate_series(1, 60) as i;
select pg_temp.reject($q$select public.set_goal(250, '56200000-0000-4000-8000-000000000001')$q$, 'RATE_LIMITED');
select pg_temp.reject($q$select public.set_goal(250, '56200000-0000-4000-8000-000000000001')$q$, 'PT429');
do $$
begin
  -- A retry of an accepted request still returns its stored result.
  if public.set_goal(250, '56100000-0000-4000-8000-000000000060') -> 'player' is null then
    raise exception 'Retry lost its result';
  end if;
end;
$$;
select pg_temp.act('56000000-0000-4000-8000-000000000002');
select public.set_goal(400, '56100000-0000-4000-8000-000000000001');
select 'ok 8 - A player over 60 new commands a minute gets 429, retries still work and others are unaffected' as tap;

reset role;
update private.commands set created_at = created_at - interval '61 seconds'
where user_id = '56000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act('56000000-0000-4000-8000-000000000001');
do $$
begin
  if public.set_goal(100, '56200000-0000-4000-8000-000000000001') -> 'player' is null then
    raise exception 'Limit did not reset';
  end if;
end;
$$;
select 'ok 9 - The limit is a rolling minute' as tap;

rollback;
