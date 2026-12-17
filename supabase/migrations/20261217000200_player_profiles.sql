create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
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
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  timezone text not null default 'UTC',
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
create function private.set_beta_admission(p_user_id uuid, p_approved boolean, p_reason text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from auth.users
    where id = p_user_id and (not p_approved or (is_anonymous is false and deleted_at is null))
    for update;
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
revoke all on function private.set_beta_admission(uuid, boolean, text) from public, anon, authenticated, service_role;
