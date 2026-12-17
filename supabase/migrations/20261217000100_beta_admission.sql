-- The API exposes public only. Application roles cannot change the decision log.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;
grant usage on schema private to authenticated;

create table private.beta_admission_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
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
    join auth.users as u on u.id = e.user_id
    where e.user_id = (select auth.uid()) and u.is_anonymous is false and u.deleted_at is null
    order by e.id desc limit 1
  ), false);
$$;
revoke all on function private.is_admitted() from public, anon, authenticated, service_role;
grant execute on function private.is_admitted() to authenticated;
