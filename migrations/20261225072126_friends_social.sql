-- All browser operations run with the caller's privileges. The existing friend RPC
-- already excludes removed, suspended, pending and blocked players.
create function private.social_me() returns text language sql stable security invoker set search_path='' as $$
  select player_code from public.profiles where user_id=(select auth.uid()) and (select private.is_admitted())
$$;
create function private.social_circle() returns text[] language sql stable security invoker set search_path='' as $$
  select array[private.social_me()] || array(select p->>'code' from jsonb_array_elements(public.friend_list()->'people') p where p->>'state'='friends')
$$;
revoke all on function private.social_me(), private.social_circle() from public,anon,authenticated,service_role;
grant execute on function private.social_me(), private.social_circle() to authenticated;

create table public.social_posts (
  id uuid primary key,
  author text not null default private.social_me() references public.profiles(player_code) on delete cascade,
  created timestamptz not null default clock_timestamp(),
  kind text not null check(kind in ('Update','Suggestion','Achievement','Proof','New roadmap')),
  body text not null check(length(body)<=2000),
  title text not null default '' check(length(title)<=140),
  photo text check(length(photo)<=98304 and photo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$'),
  outline jsonb check(jsonb_typeof(outline)='array' and octet_length(outline::text)<=12288 and jsonb_array_length(outline) between 1 and 60),
  check ((kind='New roadmap') = (outline is not null)),
  check (kind<>'Proof' or photo is not null),
  check (btrim(body)<>'' or photo is not null or outline is not null)
);
create index social_feed on public.social_posts(author,created desc);
create table public.social_comments (
  id uuid primary key,
  post uuid not null references public.social_posts on delete cascade,
  author text not null default private.social_me() references public.profiles(player_code) on delete cascade,
  created timestamptz not null default clock_timestamp(),
  body text not null check(length(body) between 1 and 500 and btrim(body)<>'')
);
create index social_comments_post on public.social_comments(post,created);
create index social_comment_author on public.social_comments(author,created);

-- A pair has one canonical chat. Squad membership is immutable. Every reader
-- must still be friends with the other participants, including the creator.
create table public.social_rooms (
  id text primary key,
  author text not null default private.social_me() references public.profiles(player_code) on delete cascade,
  members text[] not null check(cardinality(members) between 2 and 8 and array_ndims(members)=1 and array_lower(members,1)=1 and array_position(members,null) is null),
  title text not null default '' check(length(title)<=48),
  created timestamptz not null default clock_timestamp(),
  check ((title='' and cardinality(members)=2 and members[1]<members[2] and id=members[1]||'-'||members[2])
    or (btrim(title)<>'' and id ~ '^[a-f0-9-]{36}$'))
);
create index social_room_members on public.social_rooms using gin(members);
create index social_room_author on public.social_rooms(author);
create table public.social_messages (
  id uuid primary key,
  room text not null references public.social_rooms on delete cascade,
  author text not null default private.social_me() references public.profiles(player_code) on delete cascade,
  created timestamptz not null default clock_timestamp(),
  changed timestamptz,
  body text not null check(length(body)<=2000),
  quoted uuid,
  milestone text check(length(milestone) between 1 and 140),
  post uuid references public.social_posts on delete cascade,
  check(btrim(body)<>'' or post is not null or milestone is not null),
  check(post is null or (body='' and milestone is null))
);
create index social_messages_room on public.social_messages(room,created desc);
create index social_messages_author on public.social_messages(author,created);
create index social_messages_post on public.social_messages(post) where post is not null;
create table public.social_marks (
  author text not null default private.social_me() references public.profiles(player_code) on delete cascade,
  kind text not null check(kind in ('like','save','emoji','hide','pin')),
  item uuid not null,
  value text not null default '',
  post uuid generated always as (case when kind in ('like','save') then item end) stored references public.social_posts on delete cascade,
  message uuid generated always as (case when kind in ('emoji','hide','pin') then item end) stored references public.social_messages on delete cascade,
  primary key(author,kind,item),
  check (case when kind='emoji' then value in ('❤️','😂','🔥','👍','😭','🎉') else value='' end)
);
create index social_marks_item on public.social_marks(item);
create table public.social_reads (
  author text not null default private.social_me() references public.profiles(player_code) on delete cascade,
  room text not null references public.social_rooms on delete cascade,
  seen timestamptz,
  receipt boolean not null default false,
  typing timestamptz check(typing is null or isfinite(typing)),
  primary key(author,room)
);
create index social_reads_room on public.social_reads(room);
alter table public.social_posts enable row level security;
alter table public.social_comments enable row level security;
alter table public.social_rooms enable row level security;
alter table public.social_messages enable row level security;
alter table public.social_marks enable row level security;
alter table public.social_reads enable row level security;
revoke all on public.social_posts,public.social_comments,public.social_rooms,public.social_messages,public.social_marks,public.social_reads from public,anon,authenticated,service_role;

grant select, insert(id,body,kind,title,photo,outline), delete on public.social_posts to authenticated;
grant select, insert(id,post,body), delete on public.social_comments to authenticated;
grant select, insert(id,members,title) on public.social_rooms to authenticated;
grant select, insert(id,room,body,quoted,milestone,post), update(body), delete on public.social_messages to authenticated;
grant select, insert(item,kind,value), update(value), delete on public.social_marks to authenticated;
grant select, insert(room,seen,receipt,typing), update(seen,receipt,typing) on public.social_reads to authenticated;

create policy posts_visible on public.social_posts for select to authenticated using(author=any((select private.social_circle())::text[]));
create policy posts_new on public.social_posts for insert to authenticated with check(author=(select private.social_me()));
create policy posts_remove on public.social_posts for delete to authenticated using(author=(select private.social_me()));
create policy replies_visible on public.social_comments for select to authenticated using(author=any((select private.social_circle())::text[]) and post in (select id from public.social_posts));
create policy replies_new on public.social_comments for insert to authenticated with check(author=(select private.social_me()) and post in (select id from public.social_posts));
create policy replies_remove on public.social_comments for delete to authenticated using(author=(select private.social_me()));
create policy chats_visible on public.social_rooms for select to authenticated using(members @> array[(select private.social_me())] and members <@ (select private.social_circle()));
create policy chats_new on public.social_rooms for insert to authenticated with check(author=(select private.social_me()) and author=any(members) and members <@ (select private.social_circle()));
create policy texts_visible on public.social_messages for select to authenticated using(room in (select id from public.social_rooms) and (post is null or post in (select id from public.social_posts)));
create policy texts_new on public.social_messages for insert to authenticated with check(author=(select private.social_me()) and room in (select id from public.social_rooms) and (post is null or post in (select id from public.social_posts)));
create policy texts_edit on public.social_messages for update to authenticated using(author=(select private.social_me()) and post is null and milestone is null and room in (select id from public.social_rooms)) with check(author=(select private.social_me()));
create policy texts_remove on public.social_messages for delete to authenticated using(author=(select private.social_me()));
create policy marks_visible on public.social_marks for select to authenticated using(
  (author=(select private.social_me()) or (kind in ('like','emoji') and author=any((select private.social_circle())::text[])))
  and (post in (select id from public.social_posts) or message in (select id from public.social_messages)));
create policy marks_new on public.social_marks for insert to authenticated with check(author=(select private.social_me()) and
  (post in (select id from public.social_posts) or message in (select id from public.social_messages)));
create policy marks_edit on public.social_marks for update to authenticated using(author=(select private.social_me())) with check(author=(select private.social_me()));
create policy marks_remove on public.social_marks for delete to authenticated using(author=(select private.social_me()));
create policy seen_visible on public.social_reads for select to authenticated using((author=(select private.social_me()) or receipt) and room in (select id from public.social_rooms));
create policy seen_new on public.social_reads for insert to authenticated with check(author=(select private.social_me()) and room in (select id from public.social_rooms));
create policy seen_edit on public.social_reads for update to authenticated using(author=(select private.social_me()) and room in (select id from public.social_rooms)) with check(author=(select private.social_me()));
-- Bound per-player storage and bursts. Locks also serialize simultaneous inserts
-- from two devices. No background workers or automatic deletion of user content.
create function private.social_limit() returns trigger language plpgsql security invoker set search_path='' as $$
declare n int; recent int;
begin
  if tg_op='UPDATE' then new.changed:=clock_timestamp(); return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.author,52));
  execute format('select count(*), count(*) filter(where created>now()-interval ''1 minute'') from public.%I where author=$1',tg_table_name)
    into n,recent using new.author;
  if recent>=60 then raise exception 'RATE_LIMITED'; end if;
  if n>=tg_argv[0]::int then raise exception 'SOCIAL_LIMIT'; end if;
  if tg_table_name='social_rooms' then
    if (select count(distinct m) from unnest(new.members) m)<>cardinality(new.members) then raise exception 'INVALID_ROOM'; end if;
  elsif tg_table_name='social_posts' then
    if new.photo is not null and (select count(*) from public.social_posts where author=new.author and photo is not null)>=12 then raise exception 'PHOTO_LIMIT'; end if;
  elsif tg_table_name='social_messages' then
    if new.quoted is not null and not exists(select from public.social_messages where id=new.quoted and room=new.room) then raise exception 'INVALID_QUOTE'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.social_limit() from public,anon,authenticated,service_role;
create trigger bound_posts before insert on public.social_posts for each row execute function private.social_limit('80');
create trigger bound_comments before insert on public.social_comments for each row execute function private.social_limit('500');
create trigger bound_rooms before insert on public.social_rooms for each row execute function private.social_limit('100');
create trigger bound_messages before insert or update on public.social_messages for each row execute function private.social_limit('2000');

create function public.social_write(p_action text,p_data jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
declare
  me text:=private.social_me();
  target uuid:=(p_data->>'id')::uuid;
  chat text:=p_data->>'room';
  msg text:=btrim(coalesce(p_data->>'text',''));
  selected jsonb;
  last_seen timestamptz;
begin
  if me is null then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  if octet_length(p_data::text)>122880 then raise exception 'INVALID_REQUEST'; end if;
  if p_action='post' then
    insert into public.social_posts(id,kind,body,title,photo,outline)
    values(target,p_data->>'kind',msg,coalesce(p_data->>'title',''),nullif(p_data->>'image',''),p_data->'outline') on conflict do nothing;
  elsif p_action='comment' then
    insert into public.social_comments(id,post,body) values(target,(p_data->>'post')::uuid,msg) on conflict do nothing;
  elsif p_action='group' then
    insert into public.social_rooms(id,title,members)
      values(target::text,btrim(p_data->>'title'),array[me]||array(select jsonb_array_elements_text(p_data->'members'))) on conflict do nothing;
  elsif p_action='mark' then
    if (p_data->>'on')::boolean then
      insert into public.social_marks(item,kind,value) values(target,p_data->>'kind',coalesce(p_data->>'value',''))
      on conflict(author,kind,item) do update set value=excluded.value;
    else
      delete from public.social_marks where item=target and author=me and kind=p_data->>'kind';
    end if;
  elsif p_action='edit' then
    update public.social_messages set body=msg where author=me and id=target;
    if not found then raise exception 'UNAVAILABLE'; end if;
  elsif p_action='delete' then
    case p_data->>'kind'
      when 'post' then delete from public.social_posts where id=target and author=me;
      when 'comment' then delete from public.social_comments where id=target and author=me;
      when 'message' then delete from public.social_messages where id=target and author=me;
      else raise exception 'INVALID_REQUEST';
    end case;
    return found;
  elsif p_action in ('send','share','seen','typing') then
    if p_action='share' then
      if coalesce(jsonb_array_length(p_data->'rooms'),0) not between 1 and 12 or p_data->>'post' is null then raise exception 'INVALID_REQUEST'; end if;
    else
      p_data:=jsonb_set(p_data,'{rooms}',jsonb_build_array(p_data-'rooms'));
    end if;
    for selected in select jsonb_array_elements(p_data->'rooms') loop
      chat:=selected->>'room';
      if chat ~ '^Q[0-9A-F]{9}-Q[0-9A-F]{9}$' and not exists(select from public.social_rooms where id=chat) then
        insert into public.social_rooms(id,members) values(chat,string_to_array(chat,'-')) on conflict do nothing;
      end if;
      if not exists(select from public.social_rooms where id=chat) then raise exception 'UNAVAILABLE'; end if;
      if p_action='seen' then
        select created into strict last_seen from public.social_messages where id=target and room=chat;
        insert into public.social_reads(room,seen,receipt) values(chat,last_seen,coalesce((p_data->>'receipt')::boolean,false))
          on conflict(author,room) do update set seen=greatest(public.social_reads.seen,excluded.seen),receipt=excluded.receipt;
      elsif p_action='typing' then
        insert into public.social_reads(room,typing,receipt) values(chat,now(),true)
          on conflict(author,room) do update set typing=now();
      else
        insert into public.social_messages(id,room,body,quoted,milestone,post)
          values((selected->>'id')::uuid,chat,msg,(p_data->>'quote')::uuid,p_data->>'milestone',(p_data->>'post')::uuid) on conflict do nothing;
        update public.social_reads set typing=null where author=me and room=chat and typing is not null;
      end if;
    end loop;
  else raise exception 'INVALID_ACTION';
  end if;
  return true;
end;
$$;
create function public.social_photo(p_id uuid) returns text language sql stable security invoker set search_path='' as $$
  select photo from public.social_posts where id=p_id
$$;

-- Piggyback on the existing friendship refresh. Always deliver inbox counters.
-- Skip transcripts and feed off Social. Photos are never part of this poll.
create function public.social_updates(p_seen text,p_social text,p_view jsonb) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
  me text:=private.social_me();
  board jsonb:=public.friend_updates(p_seen);
  rooms jsonb;
  channel text:=p_view->>'room';
  max_posts int:=least(80,greatest(1,(p_view->>'posts')::int));
  max_messages int:=least(250,greatest(1,(p_view->>'messages')::int));
  result jsonb; stamp text;
begin
  if me is null then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  with hidden as materialized (select item from public.social_marks where author=me and kind='hide'),
  activity as materialized (
    select m.room,m.created,m.author,m.id from public.social_messages m where not exists(select from hidden h where h.item=m.id)
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'members',r.members,'title',r.title,
    'last',a.id,'time',a.created,'unread',(select count(*) from activity z where z.room=r.id and z.author<>me and z.created>coalesce(mine.seen,'-infinity')),
    'read',(select min(t.seen) from public.social_reads t where t.room=r.id and t.author<>me and t.receipt having count(t.seen)=cardinality(r.members)-1),
    'typing',(select t.author from public.social_reads t where t.room=r.id and t.author<>me and t.typing between now()-interval '5 seconds' and now() limit 1)
  ) order by coalesce(a.created,r.created) desc,r.id),'[]') into rooms
  from public.social_rooms r left join public.social_reads mine on mine.room=r.id and mine.author=me
  left join lateral (select * from activity where room=r.id order by created desc,id desc limit 1) a on true;
  board:=board || jsonb_build_object('rooms',rooms);
  if not coalesce((p_view->>'open')::boolean,false) then return board; end if;
  with feed as materialized (
    select id,author,created,body,kind,title,photo is not null as image,outline
    from public.social_posts
    order by (id::text=coalesce(p_view->>'focus','')) desc,created desc,id desc limit max_posts
  ), marks as materialized (select author,item,kind,value from public.social_marks),
  msgs as materialized (
    select m.* from public.social_messages m
    where m.room=channel and not exists(select from marks h where h.kind='hide' and h.item=m.id)
    order by m.created desc,m.id desc limit max_messages
  ), chat as (
    select * from msgs union all
    select m.* from public.social_messages m where m.room<>channel and m.id in (select (r->>'last')::uuid from jsonb_array_elements(rooms) r)
  )
  select jsonb_build_object(
    'posts',coalesce((select jsonb_agg(to_jsonb(f) order by created desc,id desc) from feed f),'[]'),
    'comments',coalesce((select jsonb_agg(c order by created,id) from
      (select * from public.social_comments where post in (select id from feed) order by created desc,id desc limit 500) c),'[]'),
    'messages',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('card',case when p.id is not null then
      jsonb_build_object('type',p.kind,'title',coalesce(nullif(p.title,''),nullif(left(p.body,96),''),p.kind),'postId',p.id) end)
      order by m.created,m.id) from chat m left join public.social_posts p on p.id=m.post),'[]'),
    'marks',coalesce((select jsonb_agg(k order by k.kind,k.item,k.author) from marks k where k.kind<>'hide' and
      (k.item in (select id from feed) or k.item in (select id from msgs))),'[]')
  ) into result;
  stamp:=encode(sha256(convert_to(result::text,'UTF8')),'hex');
  if stamp is distinct from p_social then board:=board||jsonb_build_object('social',result,'version',stamp); end if;
  return board;
end;
$$;
revoke all on function public.social_updates(text,text,jsonb),public.social_write(text,jsonb),public.social_photo(uuid) from public,anon,authenticated,service_role;
grant execute on function public.social_updates(text,text,jsonb),public.social_write(text,jsonb),public.social_photo(uuid) to authenticated;
