-- B05. No caller-supplied actor. Apply after the graph and reward contracts.
-- get_player checks admission, serializes the player's day rollover and returns authoritative totals.
create function public.bootstrap() returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_player jsonb := public.get_player();
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  select jsonb_build_object(
    'profile', jsonb_build_object('user_id', f.user_id, 'display_name', f.display_name,
      'handle', f.handle, 'player_code', f.player_code, 'cat_style', f.cat_style),
    'preferences', jsonb_build_object('goal', p.goal, 'visibility', p.visibility,
      'timezone', p.timezone, 'allow_invites', p.allow_invites, 'show_presence', p.show_presence,
      'settings', p.settings),
    'player', v_player,
    'maps', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category,
          'revision', r.revision, 'role', case when r.owner_id = v_uid then 'owner' else m.role end)
        order by r.updated_at desc, r.id)
      from public.roadmaps as r left join public.roadmap_members as m
        on m.map_id = r.id and m.user_id = v_uid
      where r.owner_id = v_uid or m.user_id = v_uid
    ), '[]'::jsonb))
  into v_result
  from public.profiles as f join public.preferences as p using (user_id)
  where f.user_id = v_uid;
  if v_result is null then raise exception 'FORBIDDEN' using errcode = 'PT403'; end if;
  return v_result;
end;
$$;

-- Compare the pair the editor actually saw. Never let an old tab overwrite another device.
create function public.save_profile(p_expected_handle text, p_expected_name text,
  p_handle text, p_name text, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_admitted();
  v_result jsonb;
begin
  if p_handle is null or p_handle collate "C" !~ '^[a-z0-9_]{3,24}$'
      or p_name is null or length(btrim(p_name)) not between 1 and 32 then
    perform private.fail('INVALID_PROFILE');
  end if;
  v_result := private.claim_command(p_request_id, 'save_profile',
    jsonb_build_array(p_expected_handle, p_expected_name, p_handle, p_name));
  if v_result is not null then return v_result; end if;
  begin
    update public.profiles set handle = p_handle, display_name = btrim(p_name)
    where user_id = v_uid and handle = p_expected_handle and display_name = p_expected_name;
    if not found then perform private.fail('STALE_VERSION', 'PT409'); end if;
  exception when unique_violation then
    perform private.fail('HANDLE_TAKEN', 'PT409');
  end;
  return private.finish_command(p_request_id, '{"saved":true}'::jsonb);
end;
$$;

revoke all on function public.bootstrap(), public.save_profile(text,text,text,text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.bootstrap(), public.save_profile(text,text,text,text,uuid)
  to authenticated;
