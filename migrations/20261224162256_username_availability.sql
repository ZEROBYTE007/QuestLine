-- Protect official role names and common impersonations. Keep existing
-- handles intact, including the generated ones used before signup.
create function private.reserved_username(candidate text) returns boolean
language sql immutable strict set search_path='' as $$
  with normalized as (
    select translate(replace(lower(candidate collate "C"),'_',''),'013457l','oieasti') as folded,
           replace(lower(candidate collate "C"),'_','') as raw
  )
  select candidate ~ '^player_[a-f0-9]{12}$' or exists (
    select from unnest(array[folded,translate(btrim(raw,'0123456789'),'013457l','oieasti')]) as v(name)
    where name ~ translate('^(the|real|official)?(questline|admin|administrator|staff|moderator|support|helpdesk|security|system|official)(team|official|staff|admin|support|moderator|security|help|hq)?$','l','i')
       or name ~ translate('^(admin|support|team|staff|help|security|moderator)questline$','l','i')
  )
  from normalized
$$;
create function private.guard_username() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.handle is distinct from old.handle and private.reserved_username(new.handle) then
    perform private.fail('HANDLE_RESERVED','PT409');
  end if;
  return new;
end;
$$;
revoke all on function private.reserved_username(text),private.guard_username()
  from public,anon,authenticated,service_role;
-- Covers both save_profile and the owner-only column update grant. The
-- existing unique constraint handles simultaneous claims atomically.
create trigger guard_username before update of handle on public.profiles
  for each row execute function private.guard_username();

-- One exact check and up to three usable alternatives. Read-only, no directory.
create function public.username_availability(p_handle text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me text := private.require_admitted();
  wanted text;
  base text;
  state text;
  choices jsonb := '[]';
begin
  if p_handle is null or octet_length(p_handle)>25 then
    return jsonb_build_object('status','invalid','suggestions',choices);
  end if;
  wanted := lower(regexp_replace(p_handle collate "C",'^@',''));
  if wanted collate "C" !~ '^[a-z0-9_]{3,24}$' then state := 'invalid';
  elsif exists(select from public.profiles where user_id=me and handle=wanted) then state := 'own';
  elsif private.reserved_username(wanted) then state := 'reserved';
  elsif exists(select from public.profiles where handle=wanted) then state := 'taken';
  else state := 'available';
  end if;
  if state in ('reserved','taken') then
    base := case when state='reserved' then 'explorer' else wanted end;
    with options as (
      select candidate,min(priority) as priority from unnest(array[
        regexp_replace(base,'([a-z])(byte|cat|fox|dev|code|labs|tech|wolf|star|[0-9]+)$','\1_\2'),
        left(base,22)||'07', left(base,22)||'_7','the_'||left(base,20),
        'hey_'||left(base,20), left(base,20)||'_cat'
      ] || array(select left(base,20)||'_'||n from generate_series(10,29) n))
      with ordinality as names(candidate,priority)
      group by candidate
    ), free as (
      select candidate,priority from options
      where candidate<>wanted and length(candidate)<=24
        and not private.reserved_username(candidate)
        and not exists(select from public.profiles where handle=candidate)
      order by priority limit 3
    )
    select coalesce(jsonb_agg(candidate order by priority),'[]'::jsonb) into choices from free;
  end if;
  return jsonb_build_object('status',state,'suggestions',choices);
end;
$$;
revoke all on function public.username_availability(text) from public,anon,authenticated,service_role;
grant execute on function public.username_availability(text) to authenticated;
