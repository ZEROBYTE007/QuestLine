-- Only these two RPCs can read or change the social graph. No email directory.
create table private.connections (
  sender text not null references public.profiles(user_id) on delete cascade,
  recipient text not null references public.profiles(user_id) on delete cascade,
  state text not null check (state in ('pending','friends','blocked')),
  created_at timestamptz not null default now(),
  check (sender <> recipient),
  primary key (sender,recipient)
);
create unique index connection_pair on private.connections(least(sender,recipient),greatest(sender,recipient));
create index connection_target on private.connections(recipient);
create table private.friend_settings (
  user_id text primary key references public.profiles(user_id) on delete cascade,
  requests boolean not null default true,
  share_xp boolean not null default false
);
create table private.map_invites (
  map_id uuid not null references public.roadmaps(id) on delete cascade,
  host text not null references public.profiles(user_id) on delete cascade,
  guest text not null references public.profiles(user_id) on delete cascade,
  joined boolean not null default false,
  primary key (map_id,guest),
  check (host <> guest)
);
create index invitations_guest on private.map_invites(guest);
create index invitations_host on private.map_invites(host);
alter table private.connections enable row level security;
alter table private.friend_settings enable row level security;
alter table private.map_invites enable row level security;
revoke all on private.connections, private.friend_settings, private.map_invites from public, anon, authenticated, service_role;

create function private.friend_active(subject text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select e.approved and u."emailVerified" from private.beta_admission_events e
    join auth."user" u on u.id=e.user_id where e.user_id=subject order by e.id desc limit 1),false)
$$;
revoke all on function private.friend_active(text) from public,anon,authenticated,service_role;

create function public.friend_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me text := private.require_admitted();
begin
  return jsonb_build_object(
    'requests',coalesce((select requests from private.friend_settings where user_id=me),true),
    'shareXp',coalesce((select share_xp from private.friend_settings where user_id=me),false),
    'people',coalesce((
      select jsonb_agg(jsonb_build_object(
        'name',p.display_name,'handle',p.handle,'code',p.player_code,
        'state',case when c.state <> 'pending' then c.state when c.sender=me then 'sent' else 'received' end,
        'xp',case when c.state='friends' and s.share_xp then coalesce(t.lifetime_xp,0) end
      ) order by c.created_at desc)
      from private.connections c
      join public.profiles p on p.user_id=case when c.sender=me then c.recipient else c.sender end
      left join private.friend_settings s on s.user_id=p.user_id
      left join public.player_totals t on t.user_id=p.user_id
      where (c.sender=me or c.recipient=me) and (c.state<>'blocked' or c.sender=me)
        and private.friend_active(p.user_id)
    ),'[]'::jsonb),
    'maps',coalesce((
      select jsonb_agg(jsonb_build_object('id',i.map_id,'title',m.title,'outgoing',i.host=me,
        'joined',i.joined,'code',p.player_code,'handle',p.handle) order by i.joined,m.title)
      from private.map_invites i join public.roadmaps m on m.id=i.map_id and m.owner_id=i.host
      join public.profiles p on p.user_id=case when i.host=me then i.guest else i.host end
      where (i.host=me or i.guest=me) and private.friend_active(p.user_id)
    ),'[]'::jsonb)
  );
end;
$$;

create function public.friend_action(p_action text,p_target text,p_map uuid,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := private.require_admitted();
  peer text;
  prior jsonb;
  pair private.connections;
  invite private.map_invites;
  target text := btrim(p_target);
begin
  perform pg_advisory_xact_lock(hashtextextended(me,13));
  if length(target)>32 or length(p_action)>20 then perform private.fail('INVALID_REQUEST'); end if;
  prior := private.claim_command(p_request_id,'friend_action',jsonb_build_array(p_action,target,p_map));
  if prior is not null then return prior; end if;
  if p_action in ('requests_on','requests_off','xp_on','xp_off') then
    insert into private.friend_settings(user_id) values(me) on conflict do nothing;
    if p_action in ('requests_on','requests_off') then
      update private.friend_settings set requests=p_action='requests_on' where user_id=me;
    else
      update private.friend_settings set share_xp=p_action='xp_on' where user_id=me;
    end if;
    return private.finish_command(p_request_id,'{"ok":true}');
  end if;
  -- An explicit @ always means a handle, even for handles resembling an ID.
  if p_action='request' and left(target,1)='@' then
    select user_id into peer from public.profiles where handle=lower(substr(target,2));
  else
    select user_id into peer from public.profiles where player_code=upper(target);
  end if;
  if me=peer then perform private.fail('SELF_REQUEST'); end if;
  if peer is null or not private.friend_active(peer) then perform private.fail('UNAVAILABLE'); end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(least(me,peer),greatest(me,peer))::text,14));
  select * into pair from private.connections where (sender=me and recipient=peer) or (sender=peer and recipient=me);
  if p_action='request' then
    if pair.state='blocked' or exists(select from private.friend_settings where user_id=peer and not requests) then
      perform private.fail('UNAVAILABLE');
    end if;
    if pair.state is not null then perform private.fail('CONNECTED'); end if;
    if (select count(*) from private.connections where sender=me and state='pending')>=30 then
      perform private.fail('REQUEST_LIMIT');
    end if;
    insert into private.connections(sender,recipient,state) values(me,peer,'pending');
  elsif p_action='accept' and pair.state='pending' and pair.recipient=me then
    update private.connections set state='friends' where sender=peer and recipient=me;
  elsif (p_action='decline' and pair.state='pending' and pair.recipient=me)
     or (p_action='cancel' and pair.state='pending' and pair.sender=me)
     or (p_action='unblock' and pair.state='blocked' and pair.sender=me)
     or (p_action='remove' and pair.state='friends')
     or (p_action='block' and pair.state in ('friends','pending')) then
    -- Remove only grants created through this invitation flow. Keep earned progress.
    delete from public.roadmap_members r using private.map_invites i
      where r.map_id=i.map_id and r.user_id=i.guest and r.role='player' and i.joined
      and ((i.host=me and i.guest=peer) or (i.host=peer and i.guest=me));
    delete from private.map_invites where (host=me and guest=peer) or (host=peer and guest=me);
    delete from private.connections where sender=pair.sender and recipient=pair.recipient;
    if p_action='block' then insert into private.connections(sender,recipient,state) values(me,peer,'blocked'); end if;
  elsif pair.state='friends' and p_map is not null then
    select * into invite from private.map_invites where map_id=p_map
      and ((host=me and guest=peer) or (host=peer and guest=me));
    if p_action='invite' and invite.map_id is null
      and exists(select from public.roadmaps where id=p_map and owner_id=me)
      and not exists(select from public.roadmap_members where map_id=p_map and user_id=peer) then
      insert into private.map_invites(map_id,host,guest) values(p_map,me,peer);
    elsif p_action='join' and invite.guest=me and not invite.joined
      and exists(select from public.roadmaps where id=p_map and owner_id=peer)
      and not exists(select from public.roadmap_members where map_id=p_map and user_id=me) then
      perform private.add_map_member(p_map,me,'player');
      update private.map_invites set joined=true where map_id=p_map and guest=me;
    elsif (p_action='withdraw' and invite.host=me) or (p_action='leave' and invite.guest=me) then
      if invite.joined then
        delete from public.roadmap_members where map_id=p_map and user_id=invite.guest and role='player';
      end if;
      delete from private.map_invites where map_id=p_map and guest=invite.guest;
    else perform private.fail('INVALID_ACTION'); end if;
  else perform private.fail('INVALID_ACTION'); end if;
  return private.finish_command(p_request_id,'{"ok":true}');
end;
$$;
revoke all on function public.friend_list(), public.friend_action(text,text,uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.friend_list(), public.friend_action(text,text,uuid,uuid) to authenticated;
