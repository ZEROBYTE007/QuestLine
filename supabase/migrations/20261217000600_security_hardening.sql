-- Security hardening. Every RPC write goes through private.claim_command, so a per-player
-- limit here covers create_map, save_graph, task moves, goals, purchases, seasons and profiles.
-- Supabase Auth rate-limits sign-in separately; the Data API has no per-user limit of its own.

-- One row holds the limit. Only the database owner can change it (for example from the SQL editor).
create table private.limits (
  id boolean primary key default true check (id),
  commands_per_minute integer not null default 60 check (commands_per_minute between 1 and 100000)
);
insert into private.limits default values;
alter table private.limits enable row level security;
revoke all on private.limits from public, anon, authenticated, service_role;

-- Count a player's recent receipts without scanning their whole history.
create index commands_recent on private.commands (user_id, created_at);

-- Same contract as before: a new request ID claims a receipt, a retry with the same payload
-- returns the stored result and a reused ID with another payload is REQUEST_CONFLICT.
-- A new request over the limit is RATE_LIMITED (HTTP 429). Retries never count against it,
-- so a client that lost a response can always read its first result.
create or replace function private.claim_command(p_request_id uuid, p_name text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash text := encode(sha256(convert_to(jsonb_build_array(p_name, p_payload)::text, 'UTF8')), 'hex');
  v_uid uuid := (select auth.uid());
  v_row private.commands;
begin
  if p_request_id is null then perform private.fail('INVALID_REQUEST'); end if;
  select * into v_row from private.commands as c
  where c.user_id = v_uid and c.request_id = p_request_id;
  if not found then
    if (select count(*) from private.commands as c
        where c.user_id = v_uid and c.created_at > clock_timestamp() - interval '1 minute')
      >= (select l.commands_per_minute from private.limits as l) then
      perform private.fail('RATE_LIMITED', 'PT429');
    end if;
    insert into private.commands (user_id, request_id, payload_hash)
    values (v_uid, p_request_id, v_hash)
    on conflict (user_id, request_id) do nothing;
    if found then return null; end if;
    -- Another session claimed the same ID first. Treat it as a retry.
    select * into v_row from private.commands as c
    where c.user_id = v_uid and c.request_id = p_request_id;
  end if;
  if v_row.payload_hash <> v_hash or v_row.result is null then
    perform private.fail('REQUEST_CONFLICT', 'PT409');
  end if;
  return v_row.result;
end;
$$;
