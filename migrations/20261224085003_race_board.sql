-- Voluntary device progress. Never used to issue server rewards or authorize map access.
create table private.race_cards (
  player text primary key references public.profiles(user_id) on delete cascade,
  source_id uuid not null,
  summary jsonb not null,
  tracks jsonb not null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.race_cards enable row level security;
revoke all on private.race_cards from public, anon, authenticated, service_role;

-- A device must explicitly start sharing. A stale tab cannot resume it after Stop.
create function public.race_publish(p_mode text, p_source uuid, p_card jsonb, p_tracks jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me text := private.require_admitted();
begin
  if not private.friend_active(me) then perform private.fail('FORBIDDEN'); end if;
  perform pg_advisory_xact_lock(hashtextextended(me,15));
  if p_mode='stop' then
    delete from private.race_cards where player=me;
    return true;
  end if;
  if p_mode is null or p_mode not in ('start','sync') or p_source is null
     or jsonb_typeof(p_card) is distinct from 'object'
     or jsonb_typeof(p_tracks) is distinct from 'object'
     or octet_length(p_card::text)>64000 or octet_length(p_tracks::text)>1000000
     or p_card - array['xp','life','season','day','streak','today','daily','goal','cat','activity','history','skills','focus','dailyList'] <> '{}'::jsonb
     then perform private.fail('INVALID_REQUEST'); end if;
  if p_mode='sync' and not exists(select from private.race_cards where player=me and source_id=p_source) then
    perform private.fail('SHARING_STOPPED');
  end if;
  insert into private.race_cards(player,source_id,summary,tracks)
    values(me,p_source,p_card,p_tracks)
    on conflict(player) do update set source_id=excluded.source_id,summary=excluded.summary,
      tracks=excluded.tracks,updated_at=excluded.updated_at;
  return true;
end;
$$;

-- Return no device identifiers, emails, proofs or private notes. Recheck membership
-- on every read, including when an invitation was withdrawn since the last update.
create function public.race_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me text := private.require_admitted();
begin
  if not private.friend_active(me) then perform private.fail('FORBIDDEN'); end if;
  return public.friend_list() || jsonb_build_object(
    'sharing',exists(select from private.race_cards where player=me),
    'cards',coalesce((
      select jsonb_object_agg(p.player_code,jsonb_build_object(
        'summary',r.summary,'updated',r.updated_at,'tracks',coalesce((
          select jsonb_object_agg(m.id,r.tracks->(m.id::text))
            from public.roadmaps m
            where r.tracks ? (m.id::text)
              and (m.owner_id=me or exists(select from public.roadmap_members v where v.map_id=m.id and v.user_id=me))
              and (m.owner_id=p.user_id or exists(select from public.roadmap_members v where v.map_id=m.id and v.user_id=p.user_id))
              and private.friend_active(m.owner_id)
        ),'{}'::jsonb)))
      from private.connections c
      join public.profiles p on p.user_id=case when c.sender=me then c.recipient else c.sender end
      join private.race_cards r on r.player=p.user_id
      where (c.sender=me or c.recipient=me) and c.state='friends' and private.friend_active(p.user_id)
    ),'{}'::jsonb)
  );
end;
$$;
revoke all on function public.race_board(), public.race_publish(text,uuid,jsonb,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.race_board(), public.race_publish(text,uuid,jsonb,jsonb) to authenticated;
