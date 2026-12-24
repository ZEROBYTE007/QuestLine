-- A link is an invitation from its creator, never a public player identifier.
create table private.friend_links (
  fingerprint bytea primary key,
  creator text not null references public.profiles(user_id) on delete cascade,
  expires timestamptz not null default (now()+interval '7 days')
);
create index friend_link_owner on private.friend_links(creator,expires);
alter table private.friend_links enable row level security;
revoke all on private.friend_links from public,anon,authenticated,service_role;

create function public.friend_link(p_token uuid, p_issue boolean, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me text := private.require_admitted();
  peer text;
  existing private.connections;
  prior jsonb;
  digest bytea := sha256(uuid_send(p_token));
begin
  if not private.friend_active(me) then perform private.fail('FORBIDDEN'); end if;
  if p_token is null or p_issue is null then perform private.fail('INVALID_REQUEST'); end if;
  perform pg_advisory_xact_lock(hashtextextended(me,13));
  prior := private.claim_command(p_request_id,'friend_link',jsonb_build_array(p_issue,p_token));
  if prior is not null then return prior; end if;
  if p_issue then
    if exists(select from private.friend_settings where user_id=me and not requests) then
      perform private.fail('UNAVAILABLE');
    end if;
    delete from private.friend_links where creator=me and expires<=now();
    if (select count(*) from private.friend_links where creator=me)>=30 then
      perform private.fail('LINK_LIMIT');
    end if;
    insert into private.friend_links(fingerprint,creator) values(digest,me);
    return private.finish_command(p_request_id,'{"ok":true}');
  end if;

  -- Concurrent opens serialize here. Failure rolls back consumption.
  delete from private.friend_links where fingerprint=digest and expires>now() returning creator into peer;
  if peer is null then perform private.fail('LINK_EXPIRED'); end if;
  if peer=me then perform private.fail('SELF_REQUEST'); end if;
  if not private.friend_active(peer) or exists(select from private.friend_settings where user_id in (me,peer) and not requests)
    then perform private.fail('UNAVAILABLE'); end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(least(me,peer),greatest(me,peer))::text,14));
  select * into existing from private.connections where (sender=me and recipient=peer) or (sender=peer and recipient=me);
  if existing.state='blocked' then perform private.fail('UNAVAILABLE');
  elsif existing.state='pending' then
    update private.connections set state='friends' where sender=existing.sender and recipient=existing.recipient;
  elsif existing.state is null then
    insert into private.connections(sender,recipient,state) values(peer,me,'friends');
  end if;
  return private.finish_command(p_request_id,(select jsonb_build_object('handle',handle,'already',coalesce(existing.state='friends',false))
    from public.profiles where user_id=peer));
end;
$$;

create function private.cancel_friend_links() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from private.friend_links where creator=new.user_id;
  return new;
end;
$$;
revoke all on function private.cancel_friend_links() from public,anon,authenticated,service_role;
create trigger cancel_links after insert or update of requests on private.friend_settings
  for each row when (not new.requests) execute function private.cancel_friend_links();

-- Only return the full, membership-checked board when visible data changes.
create function public.friend_updates(p_seen text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me text := private.require_admitted();
  identity jsonb;
  stamp text;
begin
  if not private.friend_active(me) then perform private.fail('FORBIDDEN'); end if;
  select jsonb_build_object('handle',handle,'display_name',display_name) into identity from public.profiles where user_id=me;
  select encode(sha256(convert_to(jsonb_build_array(identity,public.friend_list(),
    (select jsonb_agg(jsonb_build_array(r.player,r.updated_at) order by r.player)
     from private.race_cards r where r.player=me or r.player in (
       select case when c.sender=me then c.recipient else c.sender end from private.connections c
       where (c.sender=me or c.recipient=me) and c.state='friends' and private.friend_active(case when c.sender=me then c.recipient else c.sender end)
     )))::text,'UTF8')),'hex') into stamp;
  if stamp=p_seen then return jsonb_build_object('stamp',stamp); end if;
  return jsonb_build_object('stamp',stamp,'identity',identity,'board',public.race_board());
end;
$$;
revoke all on function public.friend_link(uuid,boolean,uuid), public.friend_updates(text) from public,anon,authenticated,service_role;
grant execute on function public.friend_link(uuid,boolean,uuid), public.friend_updates(text) to authenticated;
