-- Standard TAP output for Supabase and the embedded runner. An unexpected
-- SQL error aborts the transaction before the corresponding ok line.
begin;
select '1..10' as tap;

-- Always run as the role under test. A different SQLSTATE must fail the test.
create function pg_temp.expect_error(statement text, expected text default '42501')
returns void language plpgsql security invoker as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception 'Expected % from %', expected, statement;
end;
$$;

-- A and B are admitted. C has a valid login only. D is anonymous.
insert into auth.users (id, is_anonymous) values
  ('10000000-0000-4000-8000-000000000001', false),
  ('10000000-0000-4000-8000-000000000002', false),
  ('10000000-0000-4000-8000-000000000003', false),
  ('10000000-0000-4000-8000-000000000004', true);
select pg_temp.expect_error($q$select private.set_beta_admission(
  '10000000-0000-4000-8000-000000000004', true, 'Anonymous')$q$, '22023');
select pg_temp.expect_error($q$select private.set_beta_admission(
  '10000000-0000-4000-8000-000000000003', true, '  ')$q$, '23514');
select private.set_beta_admission('10000000-0000-4000-8000-000000000001', true, 'Test A');
select private.set_beta_admission('10000000-0000-4000-8000-000000000002', true, 'Test B');
do $$
begin
  if (select count(*) from public.profiles where user_id::text like '10000000-0000-4000-8000-00000000000_') <> 2
    or (select count(*) from public.preferences where user_id::text like '10000000-0000-4000-8000-00000000000_') <> 2
  then raise exception 'Unexpected provisioning'; end if;
end;
$$;
select 'ok 1 - Only approved accounts get a profile and preferences' as tap;

set local role anon;
select pg_temp.expect_error('select * from public.profiles');
select pg_temp.expect_error('select * from public.preferences');
select pg_temp.expect_error('select * from private.beta_admission_events');
select pg_temp.expect_error('select private.is_admitted()');
reset role;
select 'ok 2 - Guest access is denied' as tap;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000003","user_metadata":{"approved":true}}';
do $$
begin
  if auth.uid() is distinct from '10000000-0000-4000-8000-000000000003'::uuid
    or private.is_admitted() or exists (select from public.profiles) or exists (select from public.preferences)
  then raise exception 'Unapproved login saw beta data'; end if;
  update public.profiles set display_name = 'Changed';
  if found then raise exception 'Unapproved profile edit'; end if;
  update public.preferences set allow_invites = true;
  if found then raise exception 'Unapproved preference edit'; end if;
end;
$$;
select 'ok 3 - A login and claimed approval grant no access' as tap;

select pg_temp.expect_error('select * from private.beta_admission_events');
select pg_temp.expect_error($q$insert into private.beta_admission_events (user_id, approved, reason)
  values (auth.uid(), true, 'Self')$q$);
select pg_temp.expect_error($q$select private.set_beta_admission(auth.uid(), true, 'Self')$q$);
select pg_temp.expect_error('insert into public.profiles (user_id) values (auth.uid())');
select pg_temp.expect_error('insert into public.preferences (user_id) values (auth.uid())');
select 'ok 4 - An account cannot approve or provision itself or inspect the audit log' as tap;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001"}';
do $$
begin
  if not private.is_admitted() or (select count(*) from public.profiles) <> 1
    or not exists (select from public.profiles where user_id = auth.uid() and player_code ~ '^Q[0-9A-F]{9}$')
    or (select count(*) from public.preferences) <> 1
    or not exists (select from public.preferences where user_id = auth.uid() and goal = 250
                   and visibility = 'Private' and not allow_invites and not show_presence)
  then raise exception 'Expected only A with private defaults'; end if;
  update public.profiles set display_name = 'Player A', handle = 'b02_test_a';
  if not found then raise exception 'A could not edit profile'; end if;
  update public.preferences set visibility = 'Public', settings = '{"sounds":true}';
  if not found then raise exception 'A could not edit preferences'; end if;
end;
$$;
select 'ok 5 - An approved player can read and edit their own rows with private defaults' as tap;

select pg_temp.expect_error('update public.profiles set user_id = gen_random_uuid()');
select pg_temp.expect_error($q$update public.profiles set player_code = 'Q123456789'$q$);
select pg_temp.expect_error($q$update public.profiles set cat_style = '{"coat":"Ginger"}'$q$);
select pg_temp.expect_error($q$update public.preferences set timezone = 'Asia/Kolkata'$q$);
select pg_temp.expect_error('delete from public.preferences');
select pg_temp.expect_error('delete from public.profiles');
select pg_temp.expect_error($q$update public.profiles set handle = 'BAD HANDLE'$q$, '23514');
-- B04: the goal decides a gold reward, so only public.set_goal may change it.
select pg_temp.expect_error('update public.preferences set goal = 100');
select pg_temp.expect_error($q$update public.preferences set settings = '[]'$q$, '23514');
select 'ok 6 - IDs and server fields stay protected and invalid settings fail' as tap;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002"}';
do $$
begin
  if (select count(*) from public.profiles) <> 1 or (select count(*) from public.preferences) <> 1
    or not exists (select from public.profiles where user_id = auth.uid() and display_name = 'Player')
    or not exists (select from public.preferences where user_id = auth.uid() and goal = 250)
  then raise exception 'B saw another account or lost default values'; end if;
  update public.profiles set display_name = 'Changed' where user_id <> auth.uid();
  if found then raise exception 'B edited another profile'; end if;
  update public.preferences set allow_invites = true where user_id <> auth.uid();
  if found then raise exception 'B edited other preferences'; end if;
end;
$$;
select pg_temp.expect_error($q$update public.profiles set handle = 'b02_test_a'$q$, '23505');
select 'ok 7 - Even a public visibility setting grants no peer access and handles remain unique' as tap;

reset role;
select private.set_beta_admission('10000000-0000-4000-8000-000000000002', false, 'Pause B');
-- Keep the same subject and claims. There is no token refresh.
set local role authenticated;
do $$
begin
  if auth.uid() is distinct from '10000000-0000-4000-8000-000000000002'::uuid
    or private.is_admitted() or exists (select from public.profiles) or exists (select from public.preferences)
  then raise exception 'Revoked player retained read access'; end if;
  update public.profiles set display_name = 'Revoked';
  if found then raise exception 'Revoked profile edit'; end if;
  update public.preferences set allow_invites = true;
  if found then raise exception 'Revoked preference edit'; end if;
end;
$$;
select 'ok 8 - Revocation blocks reads and writes with unchanged claims' as tap;

reset role;
select private.set_beta_admission('10000000-0000-4000-8000-000000000001', true, 'Confirm A');
select private.set_beta_admission('10000000-0000-4000-8000-000000000002', true, 'Restore B');
do $$
begin
  if (select array_agg(approved order by id) from private.beta_admission_events
      where user_id = '10000000-0000-4000-8000-000000000002') is distinct from array[true, false, true]
    or not exists (select from public.profiles join public.preferences using (user_id)
                   where handle = 'b02_test_a' and display_name = 'Player A' and visibility = 'Public')
  then raise exception 'Incomplete audit or approval replaced player data'; end if;
end;
$$;
set local role authenticated;
do $$
begin
  if not private.is_admitted() or not exists (select from public.profiles where display_name = 'Player')
    or not exists (select from public.preferences where goal = 250)
  then raise exception 'Restored player lost access or state'; end if;
end;
$$;
select 'ok 9 - Decisions are recorded and repeat approval preserves existing data' as tap;

reset role;
delete from auth.users where id = '10000000-0000-4000-8000-000000000002';
do $$
declare
  b constant uuid := '10000000-0000-4000-8000-000000000002';
begin
  if exists (select from public.profiles where user_id = b)
    or exists (select from public.preferences where user_id = b)
    or exists (select from private.beta_admission_events where user_id = b)
  then raise exception 'Deleted user left account data'; end if;
end;
$$;
select 'ok 10 - Account deletion clears profile, preferences and admission history' as tap;
rollback;
