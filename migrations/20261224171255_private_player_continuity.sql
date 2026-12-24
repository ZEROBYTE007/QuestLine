-- One bounded private save and read receipts per approved player. No player directory access.
create table public.player_continuity (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  revision bigint not null default 0,
  saved_at timestamptz,
  operation uuid,
  snapshot text check (octet_length(snapshot) <= 393216 and jsonb_typeof(snapshot::jsonb)='object'),
  receipts text[] not null default '{}' check (cardinality(receipts) <= 128 and octet_length(receipts::text) <= 32768)
);
alter table public.player_continuity enable row level security;
revoke all on public.player_continuity from public,anon,authenticated,service_role;
grant select, insert(owner_id), update(snapshot,operation,receipts) on public.player_continuity to authenticated;
create policy continuity_read on public.player_continuity for select to authenticated
  using (owner_id=(select auth.uid()) and (select private.is_admitted()));
create policy continuity_add on public.player_continuity for insert to authenticated
  with check (owner_id=(select auth.uid()) and (select private.is_admitted()));
create policy continuity_change on public.player_continuity for update to authenticated
  using (owner_id=(select auth.uid()) and (select private.is_admitted()))
  with check (owner_id=(select auth.uid()) and (select private.is_admitted()));

create function private.continuity_revision() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.operation is null or new.operation is not distinct from old.operation or new.snapshot is null then
    raise exception 'INVALID_SAVE';
  end if;
  new.revision := old.revision+1;
  new.saved_at := now();
  return new;
end;
$$;
revoke all on function private.continuity_revision() from public,anon,authenticated,service_role;
create trigger version_continuity before update of snapshot,operation on public.player_continuity
  for each row execute function private.continuity_revision();

create function public.read_continuity(p_load boolean) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  if not coalesce(private.is_admitted(),false) then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  select jsonb_build_object('revision',revision,'savedAt',saved_at,'receipts',receipts,
     'snapshot',case when p_load then snapshot end)
    into result from public.player_continuity where owner_id=auth.uid();
  return coalesce(result,'{"revision":0,"receipts":[]}'::jsonb);
end;
$$;

create function public.save_continuity(p_expected bigint,p_snapshot text,p_operation uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare current_row public.player_continuity%rowtype;
begin
  if not coalesce(private.is_admitted(),false) then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  insert into public.player_continuity(owner_id) values(auth.uid()) on conflict do nothing;
  select * into strict current_row from public.player_continuity where owner_id=auth.uid() for update;
  if current_row.operation=p_operation and current_row.snapshot=p_snapshot then
    return jsonb_build_object('revision',current_row.revision,'savedAt',current_row.saved_at);
  end if;
  if current_row.revision is distinct from p_expected then
    return jsonb_build_object('revision',current_row.revision,'savedAt',current_row.saved_at,'conflict',true);
  end if;
  update public.player_continuity set snapshot=p_snapshot,operation=p_operation
    where owner_id=auth.uid() returning * into current_row;
  return jsonb_build_object('revision',current_row.revision,'savedAt',current_row.saved_at);
end;
$$;

create function public.read_notices(p_ids text[]) returns text[]
language plpgsql security invoker set search_path='' as $$
declare result text[];
begin
  if not coalesce(private.is_admitted(),false) then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  if cardinality(p_ids)>128 then raise exception 'INVALID_ACTION'; end if;
  insert into public.player_continuity(owner_id) values(auth.uid()) on conflict do nothing;
  update public.player_continuity set receipts=array(
    select item from unnest(p_ids || receipts) with ordinality as u(item,ord)
    where length(item) between 1 and 160 group by item order by min(ord) limit 128
  ) where owner_id=auth.uid() returning receipts into result;
  return result;
end;
$$;
revoke all on function public.read_continuity(boolean), public.save_continuity(bigint,text,uuid), public.read_notices(text[]) from public,anon,authenticated,service_role;
grant execute on function public.read_continuity(boolean), public.save_continuity(bigint,text,uuid), public.read_notices(text[]) to authenticated;
