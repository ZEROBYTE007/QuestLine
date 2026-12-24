-- Administrators are provisioned by the database operator, never the browser.
create table private.admins (
  user_id text primary key references auth."user"(id) on delete cascade
);
create table private.registration (
  singleton boolean primary key default true check (singleton),
  opened boolean not null default false,
  changed_by text,
  changed_at timestamptz not null default now()
);
insert into private.registration default values;
create table private.visits (
  user_id text primary key references auth."user"(id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table private.admins enable row level security;
alter table private.registration enable row level security;
alter table private.visits enable row level security;
revoke all on private.admins, private.registration, private.visits from public, anon, authenticated, service_role;

alter table private.beta_admission_events add column actor_id text,
  add column decision text check (decision in ('approved','rejected','suspended','revoked'));

create function private.admin_check() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admitted() and exists(select 1 from private.admins where user_id=auth.uid())
$$;
revoke all on function private.admin_check() from public, anon, authenticated, service_role;

-- Called on entry to online mode. Open registration never overrides a manual decision.
create function public.player_access() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  subject text := auth.uid();
  state text;
begin
  if not exists(select 1 from auth."user" where id=subject and "emailVerified" is true) then
    raise exception 'FORBIDDEN' using errcode='PT403';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(subject,0));
  select coalesce(decision, case when approved then 'approved' else 'revoked' end)
    into state from private.beta_admission_events where user_id=subject order by id desc limit 1;
  if state is null and (select opened from private.registration where singleton for share) then
    perform private.set_beta_admission(subject,true,'Open registration');
    state := 'approved';
  end if;
  if state='approved' then
    insert into private.visits(user_id) values(subject)
    on conflict(user_id) do update set seen_at=now()
      where private.visits.seen_at < now() - interval '10 minutes';
  end if;
  return jsonb_build_object('state',coalesce(state,'pending'),'admin',private.admin_check());
end;
$$;

create function public.admin_dashboard(p_search text, p_filter text, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.admin_check() then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  with players as materialized (
    select u.id, u.email, u."createdAt" as joined, p.display_name as name, p.handle,
      v.seen_at as seen, a.user_id is not null as admin,
      coalesce(e.id,0)::text as version,
      coalesce(e.decision,case when e.approved then 'approved' when e.id is null then 'pending' else 'revoked' end) as state
    from auth."user" u
    left join public.profiles p on p.user_id=u.id
    left join private.visits v on v.user_id=u.id
    left join private.admins a on a.user_id=u.id
    left join lateral (select id, approved, decision from private.beta_admission_events
      where user_id=u.id order by id desc limit 1) e on true
    where u."emailVerified" is true
  ), matches as (
    select * from players where (p_filter='all' or state=p_filter)
      and strpos(lower(concat_ws(' ',email,name,handle)),lower(left(trim(p_search),200)))>0
  ), page as (
    select * from matches order by (state='pending') desc, joined desc, id
      limit 20 offset greatest(0,p_page)::bigint*20
  )
  select jsonb_build_object(
    'open',(select opened from private.registration),
    'total',count(*),'pending',count(*) filter(where state='pending'),
    'active',count(*) filter(where state='approved' and seen >= now()-interval '7 days'),
    'newUsers',count(*) filter(where joined >= now()-interval '7 days'),
    'matches',(select count(*) from matches),
    'users',coalesce((select jsonb_agg(page order by (state='pending') desc,joined desc,id) from page),'[]'::jsonb)
  ) into result from players;
  return result;
end;
$$;

create function public.admin_change(p_action text,p_target text,p_version text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  previous text;
  revision bigint;
  next_state text;
  actor text := auth.uid();
begin
  if not private.admin_check() then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  if p_action in ('open','close') then
    update private.registration set opened=(p_action='open'), changed_at=now(), changed_by=actor
      where singleton and opened::text=p_version;
    if not found then raise exception 'STALE_VERSION' using errcode='PT409'; end if;
    return true;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_target,0));
  if exists(select 1 from private.admins where user_id=p_target) or
    not exists(select 1 from auth."user" where id=p_target and "emailVerified" is true) then
    raise exception 'FORBIDDEN' using errcode='PT403';
  end if;
  select id, coalesce(decision,case when approved then 'approved' else 'revoked' end)
    into revision,previous from private.beta_admission_events where user_id=p_target order by id desc limit 1;
  if coalesce(revision,0)::text is distinct from p_version then
    raise exception 'STALE_VERSION' using errcode='PT409';
  end if;
  next_state := case
    when p_action='approve' and previous is distinct from 'approved' then 'approved'
    when p_action='reject' and previous is null then 'rejected'
    when p_action='suspend' and previous='approved' then 'suspended'
    when p_action='revoke' and previous in ('approved','suspended') then 'revoked'
  end;
  if next_state is null then raise exception 'INVALID_ACTION' using errcode='PT400'; end if;
  perform private.set_beta_admission(p_target,next_state='approved','Dashboard ' || next_state);
  update private.beta_admission_events set decision=next_state,actor_id=actor
    where id=(select max(id) from private.beta_admission_events where user_id=p_target);
  return true;
end;
$$;
revoke all on function public.player_access(), public.admin_dashboard(text,text,integer),
  public.admin_change(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.player_access(), public.admin_dashboard(text,text,integer),
  public.admin_change(text,text,text) to authenticated;
