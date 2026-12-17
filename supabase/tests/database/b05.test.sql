begin;
select '1..7' as tap;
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

insert into auth.users(id, is_anonymous) values
  ('51000000-0000-4000-8000-000000000001', false),
  ('51000000-0000-4000-8000-000000000002', false),
  ('51000000-0000-4000-8000-000000000003', false);
select private.set_beta_admission('51000000-0000-4000-8000-000000000001',true,'Test A');
select private.set_beta_admission('51000000-0000-4000-8000-000000000002',true,'Test B');
update public.profiles set handle = 'fixture_b05_a' where user_id = '51000000-0000-4000-8000-000000000001';
insert into public.roadmaps (id,owner_id,title,category) values
  ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','Private','Tech'),
  ('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000001','Shared','Tech');
select private.add_map_member('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000002','player');

set local role anon;
select pg_temp.reject('select public.bootstrap()', '42501');
select pg_temp.reject($q$select public.save_profile('a','b','ccc','d',gen_random_uuid())$q$, '42501');
select 'ok 1 - Guests cannot load or write a cloud profile' as tap;

set local role authenticated;
select pg_temp.act('51000000-0000-4000-8000-000000000003');
select pg_temp.reject('select public.bootstrap()', 'FORBIDDEN');
select pg_temp.reject($q$select public.save_profile('a','b','ccc','d',gen_random_uuid())$q$, 'FORBIDDEN');
select 'ok 2 - An Auth login alone grants nothing' as tap;

select pg_temp.act('51000000-0000-4000-8000-000000000001');
do $$
declare s jsonb := public.bootstrap();
begin
  if s #>> '{profile,handle}' is distinct from 'fixture_b05_a'
    or s #>> '{player,playerId}' is distinct from auth.uid()::text
    or s #>> '{preferences,visibility}' is distinct from 'Private'
    or jsonb_array_length(s->'maps') is distinct from 2
    or s #>> '{maps,0,role}' is distinct from 'owner'
  then raise exception 'Invalid account snapshot'; end if;
end;
$$;
select 'ok 3 - Owner snapshot has the player, preferences and both maps' as tap;

select public.save_profile('fixture_b05_a','Player','fixture_b05_new','River','53000000-0000-4000-8000-000000000001');
select public.save_profile('fixture_b05_a','Player','fixture_b05_new','River','53000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$select public.save_profile('fixture_b05_a','Player','fixture_b05_new','Other',
  '53000000-0000-4000-8000-000000000001')$q$, 'REQUEST_CONFLICT');
select 'ok 4 - A retry returns the receipt and a changed request conflicts' as tap;
select pg_temp.reject($q$select public.save_profile('fixture_b05_a','Player','old','Old tab',gen_random_uuid())$q$, 'STALE_VERSION');
select pg_temp.reject($q$select public.save_profile('fixture_b05_new','River','!!','Name',gen_random_uuid())$q$, 'INVALID_PROFILE');
do $$ begin
  if public.bootstrap() #>> '{profile,display_name}' is distinct from 'River' then raise exception 'Stale write'; end if;
end; $$;
select 'ok 5 - Invalid and stale edits preserve the latest name' as tap;

select pg_temp.act('51000000-0000-4000-8000-000000000002');
do $$
declare s jsonb := public.bootstrap();
begin
  if s #>> '{profile,user_id}' is distinct from auth.uid()::text
    or jsonb_array_length(s->'maps') is distinct from 1
    or s #>> '{maps,0,title}' is distinct from 'Shared'
    or s #>> '{maps,0,role}' is distinct from 'player'
  then raise exception 'Cross-account read'; end if;
  perform pg_temp.reject(format('select public.save_profile(%L,%L,%L,%L,gen_random_uuid())',
    s #>> '{profile,handle}', 'Player', 'fixture_b05_new', 'B'), 'HANDLE_TAKEN');
end;
$$;
select 'ok 6 - A member sees only their own role and cannot take an existing handle' as tap;

reset role;
select private.set_beta_admission('51000000-0000-4000-8000-000000000001',false,'Test revocation');
set local role authenticated;
select pg_temp.act('51000000-0000-4000-8000-000000000001');
select pg_temp.reject('select public.bootstrap()', 'FORBIDDEN');
select pg_temp.reject($q$select public.save_profile('fixture_b05_a','Player','fixture_b05_new','River',
  '53000000-0000-4000-8000-000000000001')$q$, 'FORBIDDEN');
select 'ok 7 - Revocation blocks reloading and replay of a previously valid receipt' as tap;
rollback;
