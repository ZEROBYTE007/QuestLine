-- B03 · Shared roadmap content and private progress. Standard TAP output for Supabase and
-- the embedded runner. An unexpected SQL error aborts the transaction before its ok line.
begin;
select '1..13' as tap;

-- Run as the role under test. A different SQLSTATE or message fails the test.
create function pg_temp.expect_error(statement text, expected text default '42501', message text default null)
returns void language plpgsql security invoker as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected and (message is null or sqlerrm = message) then return; end if;
    raise;
  end;
  raise exception 'Expected % % from %', expected, coalesce(message, ''), statement;
end;
$$;

create function pg_temp.as_user(p_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id)::text, true);
end;
$$;

-- A and B are approved, C has a login only and D is an approved outsider.
-- M1 has a phase with two identically named steps, a quest with a checklist, a boss and a
-- second phase. M2 belongs to A and has one node.
create function pg_temp.m1() returns jsonb language sql immutable as $$
  select '{
    "id": "31000000-0000-4000-8000-000000000001", "title": "Study", "category": "Tech",
    "level": "Beginner", "hours": 2, "days": 7,
    "nodes": [
      {"id": "32000000-0000-4000-8000-000000000001", "kind": "Phase", "title": "Fundamentals",
       "position": {"x": 100, "y": 100}, "mobile": {"x": 150, "y": 164.5}, "xp": 100,
       "prompt": "Work on Fundamentals.",
       "steps": [{"id": "33000000-0000-4000-8000-000000000001", "title": "Read"},
                 {"id": "33000000-0000-4000-8000-000000000002", "title": "Read"}]},
      {"id": "32000000-0000-4000-8000-000000000002", "kind": "Quest", "title": "Practice",
       "position": {"x": 100, "y": 240}, "xp": 50, "challenge": true,
       "resources": ["https://example.org/docs", ""],
       "steps": [{"id": "34000000-0000-4000-8000-000000000001", "title": "Plan"},
                 {"id": "34000000-0000-4000-8000-000000000002", "title": "Write"}]},
      {"id": "32000000-0000-4000-8000-000000000003", "kind": "Boss", "title": "Demo",
       "position": {"x": 320, "y": 100}, "xp": 100, "proofType": "text", "steps": []},
      {"id": "32000000-0000-4000-8000-000000000004", "kind": "Phase", "title": "Review",
       "position": {"x": 500, "y": 100}, "xp": 40, "steps": []}
    ],
    "edges": [
      {"id": "link", "source": "32000000-0000-4000-8000-000000000001",
       "target": "32000000-0000-4000-8000-000000000002", "sourceHandle": "branch", "targetHandle": "leaf"},
      {"id": "next", "source": "32000000-0000-4000-8000-000000000001",
       "target": "32000000-0000-4000-8000-000000000003"}
    ]
  }'::jsonb
$$;

create function pg_temp.m2() returns jsonb language sql immutable as $$
  select '{
    "id": "31000000-0000-4000-8000-000000000002", "title": "Running", "category": "Fitness",
    "nodes": [{"id": "32000000-0000-4000-8000-000000000010", "kind": "Phase", "title": "Base",
               "position": {"x": 0, "y": 0}, "xp": 50, "steps": []}],
    "edges": []
  }'::jsonb
$$;

-- Edits of M1 that a Studio client could send.
create function pg_temp.draft(p_name text) returns jsonb language plpgsql as $$
declare
  g jsonb := pg_temp.m1();
  x jsonb := pg_temp.m2();
  p1 jsonb := g #> '{nodes,0,id}';
  r jsonb;
begin
  case p_name
  when 'reordered' then
    return jsonb_set(jsonb_set(g, '{nodes,0,steps}',
        jsonb_build_array(g #> '{nodes,0,steps,1}', g #> '{nodes,0,steps,0}')),
      '{nodes,1,steps}',
        jsonb_build_array(jsonb_set(g #> '{nodes,1,steps,1}', '{title}', '"Draft"'), g #> '{nodes,1,steps,0}'));
  when 'retired' then
    r := pg_temp.draft('reordered');
    return jsonb_set(jsonb_set(r, '{nodes}', (r -> 'nodes') - 0), '{edges}', '[]');
  when 'cross_edge' then
    return jsonb_insert(g, '{edges,-1}', jsonb_build_object('source', p1, 'target', x #> '{nodes,0,id}'), true);
  when 'foreign_node' then return jsonb_insert(g, '{nodes,-1}', x #> '{nodes,0}', true);
  when 'moved_item' then
    return jsonb_set(jsonb_set(g, '{nodes,0,steps}', (g #> '{nodes,0,steps}') || jsonb_build_array(g #> '{nodes,1,steps,0}')),
      '{nodes,1,steps}', jsonb_build_array(g #> '{nodes,1,steps,1}'));
  when 'changed_kind' then return jsonb_set(g, '{nodes,0,kind}', '"Quest"');
  when 'map_id_node' then return jsonb_set(g, '{nodes,3,id}', x -> 'id');
  when 'too_many_nodes' then
    return jsonb_set(g, '{nodes}', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'kind', 'Phase',
      'title', 'Phase ' || i, 'position', jsonb_build_object('x', i, 'y', 0), 'xp', 0, 'steps', '[]'::jsonb))
      from generate_series(1, 301) as i));
  when 'too_many_edges' then
    return jsonb_set(g, '{edges}', (select jsonb_agg(g #> '{edges,0}') from generate_series(1, 901)));
  when 'bad_id' then return jsonb_set(g, '{nodes,3,id}', '"node-4"');
  when 'xp_high' then return jsonb_set(g, '{nodes,3,xp}', '501');
  when 'xp_fraction' then return jsonb_set(g, '{nodes,3,xp}', '1.5');
  when 'phase_challenge' then return jsonb_set(g, '{nodes,0,challenge}', 'true');
  when 'script_link' then return jsonb_set(g, '{nodes,1,resource}', '"javascript:alert(1)"');
  when 'blank_title' then return jsonb_set(g, '{nodes,2,title}', '"   "');
  when 'long_title' then return jsonb_set(g, '{nodes,2,title}', to_jsonb(repeat('a', 2001)));
  when 'duplicate_id' then return jsonb_set(g, '{nodes,3,steps}', jsonb_build_array(jsonb_build_object('id', p1, 'title', 'Copy')));
  when 'no_position' then return g #- '{nodes,2,position}';
  when 'steps_object' then return jsonb_set(g, '{nodes,2,steps}', '{}');
  when 'wrong_map_id' then return jsonb_set(g, '{id}', x -> 'id');
  when 'self_edge' then return jsonb_set(g, '{edges}', jsonb_build_array(jsonb_build_object('source', p1, 'target', p1)));
  when 'duplicate_edge' then return jsonb_insert(g, '{edges,-1}', g #> '{edges,0}', true);
  when 'missing_endpoint' then
    return jsonb_set(g, '{edges}', jsonb_build_array(jsonb_build_object('source', p1, 'target', gen_random_uuid())));
  when 'bad_endpoint' then
    return jsonb_set(g, '{edges}', jsonb_build_array(jsonb_build_object('source', p1, 'target', 'node-1')));
  end case;
end;
$$;

insert into auth.users (id) values
  ('30000000-0000-4000-8000-000000000001'), ('30000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000003'), ('30000000-0000-4000-8000-000000000004');
select private.set_beta_admission('30000000-0000-4000-8000-000000000001', true, 'B03 A');
select private.set_beta_admission('30000000-0000-4000-8000-000000000002', true, 'B03 B');
select private.set_beta_admission('30000000-0000-4000-8000-000000000004', true, 'B03 D');

set local role authenticated;
select pg_temp.as_user('30000000-0000-4000-8000-000000000001');
do $$
declare
  r jsonb := public.create_map(pg_temp.m1(),
    '{"current": "32000000-0000-4000-8000-000000000001", "imported": true, "pdfName": "private.pdf",
      "reference": "https://roadmap.sh/backend", "start": "2027-01-04"}',
    '35000000-0000-4000-8000-000000000001');
  m jsonb := public.get_map('31000000-0000-4000-8000-000000000001');
begin
  if r ->> 'revision' <> '1' or jsonb_typeof(r #> '{edgeIds,link}') <> 'string'
    or m #>> '{graph,revision}' <> '1' or jsonb_array_length(m #> '{graph,nodes}') <> 4
    or m #>> '{graph,nodes,0,steps,1,id}' <> '33000000-0000-4000-8000-000000000002'
    or m #>> '{graph,nodes,0,mobile,y}' <> '164.5'
    or m #> '{graph,nodes,1,resources}' <> '["https://example.org/docs"]'
    or m #>> '{graph,edges,0,id}' <> r #>> '{edgeIds,link}' or m #>> '{graph,edges,0,sourceHandle}' <> 'branch'
    or m #>> '{progress,playerId}' <> '30000000-0000-4000-8000-000000000001'
    or m #>> '{progress,state,current}' <> '32000000-0000-4000-8000-000000000001'
    or m #>> '{progress,state,pdfName}' <> 'private.pdf' or m #>> '{progress,state,start}' <> '2027-01-04'
  then raise exception 'Unexpected creation % %', r, m; end if;
  perform set_config('ql.graph', (m -> 'graph')::text, true);
end;
$$;
select 'ok 1 - An approved player creates a roadmap and owns the first progress row' as tap;

reset role;
set local role anon;
select pg_temp.expect_error($q$select public.get_map('31000000-0000-4000-8000-000000000001')$q$);
select pg_temp.expect_error($q$select public.create_map(pg_temp.m2(), '{}', gen_random_uuid())$q$);
select pg_temp.expect_error('select * from public.roadmaps');
select pg_temp.expect_error('select * from public.nodes');
select pg_temp.expect_error('select * from public.map_progress');
reset role;
set local role authenticated;
select pg_temp.as_user('30000000-0000-4000-8000-000000000003');
select pg_temp.expect_error($q$select public.get_map('31000000-0000-4000-8000-000000000001')$q$, 'PT403', 'FORBIDDEN');
select pg_temp.expect_error($q$select public.create_map(pg_temp.m2(), '{}', gen_random_uuid())$q$, 'PT403', 'FORBIDDEN');
do $$
begin
  if exists (select from public.roadmaps) or exists (select from public.nodes) or exists (select from public.edges)
    or exists (select from public.map_progress) or exists (select from public.roadmap_members)
  then raise exception 'Unapproved login saw roadmap data'; end if;
end;
$$;
select 'ok 2 - Guests and unapproved logins can neither create nor read roadmaps' as tap;

select pg_temp.as_user('30000000-0000-4000-8000-000000000004');
select pg_temp.expect_error($q$select public.get_map('31000000-0000-4000-8000-000000000001')$q$, 'PT404', 'NOT_FOUND');
select pg_temp.expect_error($q$select public.save_graph('31000000-0000-4000-8000-000000000001', 1,
  pg_temp.m1(), gen_random_uuid())$q$, 'PT404', 'NOT_FOUND');
select pg_temp.expect_error($q$select public.create_map(pg_temp.m1(), '{}', gen_random_uuid())$q$, 'PT409', 'MAP_EXISTS');
select pg_temp.expect_error($q$insert into public.roadmap_members (map_id, user_id, role) values
  ('31000000-0000-4000-8000-000000000001', auth.uid(), 'editor')$q$);
select pg_temp.expect_error($q$insert into public.map_progress (user_id, map_id) values
  (auth.uid(), '31000000-0000-4000-8000-000000000001')$q$);
select pg_temp.expect_error($q$select private.add_map_member('31000000-0000-4000-8000-000000000001',
  auth.uid(), 'editor')$q$);
do $$
begin
  if exists (select from public.roadmaps) or exists (select from public.nodes) or exists (select from public.node_steps)
  then raise exception 'Outsider saw roadmap data'; end if;
end;
$$;
select 'ok 3 - An approved outsider cannot read, join or claim a roadmap by its ID' as tap;

reset role;
select private.add_map_member('31000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'player');
-- B04 will record completions. Until then the administrator seeds A's progress.
insert into public.task_progress (user_id, map_id, task_id, done, completed_at) values
  ('30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', true, now()),
  ('30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000002', true, now());
insert into public.item_checks (user_id, map_id, item_id, checked) values
  ('30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', true);
insert into public.task_plans (user_id, map_id, target_id, due_on, notes, source) values
  ('30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000002',
   '2027-01-10', 'Private notes', '{"page": 3, "text": "Source excerpt"}');
set local role authenticated;
select pg_temp.as_user('30000000-0000-4000-8000-000000000002');
do $$
declare
  m jsonb := public.get_map('31000000-0000-4000-8000-000000000001');
begin
  if m -> 'graph' <> current_setting('ql.graph')::jsonb
    or m #>> '{progress,playerId}' <> '30000000-0000-4000-8000-000000000002'
    or m #>> '{progress,state,current}' <> '32000000-0000-4000-8000-000000000001'
    or (m #> '{progress,state}') ? 'pdfName' or (m #> '{progress,state}') ? 'reference'
    or m #>> '{progress,state,imported}' <> 'true'
    or jsonb_path_exists(m -> 'progress', '$.nodes[*] ? (@.done == true || exists(@.notes))')
    or jsonb_path_exists(m -> 'progress', '$.nodes[*].steps[*] ? (@.checked == true)')
    or exists (select from public.task_progress) or exists (select from public.item_checks)
    or exists (select from public.task_plans) or (select count(*) from public.map_progress) <> 1
  then raise exception 'B saw a different graph or A''s progress %', m; end if;
end;
$$;
select 'ok 4 - A member reads the same graph and starts with empty private progress' as tap;

select pg_temp.as_user('30000000-0000-4000-8000-000000000001');
do $$
declare
  m jsonb := public.get_map('31000000-0000-4000-8000-000000000001');
begin
  if m #>> '{progress,nodes,0,steps,0,checked}' <> 'true' or m #>> '{progress,nodes,0,steps,1,checked}' <> 'false'
    or m #>> '{progress,nodes,1,done}' <> 'true' or m #>> '{progress,nodes,1,steps,0,checked}' <> 'true'
    or m #>> '{progress,nodes,1,notes}' <> 'Private notes' or m #>> '{progress,nodes,1,dueOn}' <> '2027-01-10'
    or m #>> '{progress,nodes,1,source,page}' <> '3' or m #>> '{progress,nodes,1,unscheduled}' <> 'false'
    or m #>> '{progress,nodes,2,unscheduled}' <> 'true' or (select count(*) from public.task_progress) <> 2
  then raise exception 'A lost private progress %', m; end if;
end;
$$;
select 'ok 5 - The owner sees their own completions, checks, deadlines and notes' as tap;

select pg_temp.as_user('30000000-0000-4000-8000-000000000002');
insert into public.item_checks (map_id, item_id, checked) values
  ('31000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000002', true);
insert into public.task_plans (map_id, target_id, due_on) values
  ('31000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000002', '2027-02-01');
update public.map_progress set paused = true;
select pg_temp.expect_error($q$insert into public.item_checks (user_id, map_id, item_id, checked) values
  ('30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001',
   '34000000-0000-4000-8000-000000000002', true)$q$);
-- A phase step earns XP, so it is a task and never a free checklist tick.
select pg_temp.expect_error($q$insert into public.item_checks (map_id, item_id, checked) values
  ('31000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', true)$q$, '23514');
select pg_temp.expect_error($q$insert into public.task_progress (user_id, map_id, task_id, done, completed_at) values
  (auth.uid(), '31000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', true, now())$q$);
select pg_temp.expect_error('update public.task_progress set done = true, completed_at = now()');
select pg_temp.expect_error($q$update public.map_progress set current_node_id = '32000000-0000-4000-8000-000000000003'$q$);
do $$
begin
  update public.item_checks set checked = false where user_id <> auth.uid();
  if found then raise exception 'B changed another player''s checks'; end if;
  delete from public.task_plans where user_id <> auth.uid();
  if found then raise exception 'B removed another player''s plans'; end if;
end;
$$;
reset role;
do $$
begin
  if (select paused from public.map_progress where user_id = '30000000-0000-4000-8000-000000000001')
    or not (select paused from public.map_progress where user_id = '30000000-0000-4000-8000-000000000002')
    or (select count(*) from public.item_checks where user_id = '30000000-0000-4000-8000-000000000001' and checked) <> 1
    or not exists (select from public.task_plans where user_id = '30000000-0000-4000-8000-000000000002')
  then raise exception 'Private state leaked between players'; end if;
end;
$$;
set local role authenticated;
select 'ok 6 - Members edit only their own checks, plans and pause state and cannot record completions' as tap;

select pg_temp.expect_error($q$update public.nodes set title = 'Changed'$q$);
select pg_temp.expect_error($q$insert into public.edges (map_id, source_id, target_id, ordinal) values
  ('31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000003',
   '32000000-0000-4000-8000-000000000004', 5)$q$);
select pg_temp.expect_error('delete from public.node_steps');
select pg_temp.expect_error('update public.roadmaps set revision = 99');
select pg_temp.expect_error($q$select public.save_graph('31000000-0000-4000-8000-000000000001', 1,
  pg_temp.m1(), gen_random_uuid())$q$, 'PT403', 'FORBIDDEN');
select 'ok 7 - Content is read-only outside save_graph and a player cannot save' as tap;

reset role;
select private.add_map_member('31000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'editor');
set local role authenticated;
select pg_temp.as_user('30000000-0000-4000-8000-000000000001');
do $$
declare
  r jsonb := public.save_graph('31000000-0000-4000-8000-000000000001', 1,
    jsonb_set(pg_temp.m1(), '{title}', '"Study v2"'), '35000000-0000-4000-8000-000000000011');
begin
  if r ->> 'revision' <> '2' then raise exception 'Unexpected owner save %', r; end if;
end;
$$;
select pg_temp.as_user('30000000-0000-4000-8000-000000000002');
select pg_temp.expect_error($q$select public.save_graph('31000000-0000-4000-8000-000000000001', 1,
  jsonb_set(pg_temp.m1(), '{title}', '"B edit"'), gen_random_uuid())$q$, 'PT409', 'STALE_VERSION');
do $$
declare
  r jsonb := public.save_graph('31000000-0000-4000-8000-000000000001', 2,
    jsonb_set(pg_temp.m1(), '{title}', '"B edit"'), '35000000-0000-4000-8000-000000000013');
begin
  if r ->> 'revision' <> '3' or (select title from public.roadmaps) <> 'B edit' then
    raise exception 'Editor save failed %', r;
  end if;
end;
$$;
select 'ok 8 - Editors save against the current revision and a stale save is rejected' as tap;

select pg_temp.as_user('30000000-0000-4000-8000-000000000001');
select public.create_map(pg_temp.m2(), '{}', '35000000-0000-4000-8000-000000000020');
do $$
declare
  v_name text;
begin
  foreach v_name in array array['foreign_node', 'moved_item', 'changed_kind', 'map_id_node'] loop
    perform pg_temp.expect_error(format('select public.save_graph(%L, 3, pg_temp.draft(%L), gen_random_uuid())',
      '31000000-0000-4000-8000-000000000001', v_name), 'PT422', 'IDENTITY_CHANGED');
  end loop;
  perform pg_temp.expect_error(format('select public.save_graph(%L, 3, pg_temp.draft(%L), gen_random_uuid())',
    '31000000-0000-4000-8000-000000000001', 'cross_edge'), 'PT422', 'INVALID_EDGE');
end;
$$;
select pg_temp.expect_error($q$insert into public.task_plans (map_id, target_id, notes) values
  ('31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000010', 'Wrong map')$q$, '23514');
reset role;
-- The schema itself rejects a cross-map link or check even for the administrator.
select pg_temp.expect_error($q$insert into public.edges (map_id, source_id, target_id, ordinal) values
  ('31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001',
   '32000000-0000-4000-8000-000000000010', 9)$q$, '23503');
select pg_temp.expect_error($q$insert into public.item_checks (user_id, map_id, item_id, checked) values
  ('30000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000002',
   '34000000-0000-4000-8000-000000000001', true)$q$, '23514');
do $$
begin
  if (select revision from public.roadmaps where id = '31000000-0000-4000-8000-000000000001') <> 3 then
    raise exception 'A rejected save changed the revision';
  end if;
end;
$$;
set local role authenticated;
select 'ok 9 - Cross-map links, reused IDs and changed kinds fail in the RPC and the schema' as tap;

do $$
declare
  m jsonb;
begin
  perform public.save_graph('31000000-0000-4000-8000-000000000001', 3, pg_temp.draft('reordered'),
    '35000000-0000-4000-8000-000000000030');
  m := public.get_map('31000000-0000-4000-8000-000000000001');
  if m #>> '{graph,nodes,0,steps,0,id}' <> '33000000-0000-4000-8000-000000000002'
    or m #>> '{progress,nodes,0,steps,1,checked}' <> 'true' or m #>> '{progress,nodes,0,steps,0,checked}' <> 'false'
    or m #>> '{graph,nodes,1,steps,0,id}' <> '34000000-0000-4000-8000-000000000002'
    or m #>> '{graph,nodes,1,steps,0,title}' <> 'Draft' or m #>> '{progress,nodes,1,steps,1,checked}' <> 'true'
  then raise exception 'A reorder moved credit %', m; end if;

  perform public.save_graph('31000000-0000-4000-8000-000000000001', 4, pg_temp.draft('retired'),
    '35000000-0000-4000-8000-000000000031');
  m := public.get_map('31000000-0000-4000-8000-000000000001');
  if exists (select from jsonb_array_elements(m #> '{graph,nodes}') as n
             where n.value ->> 'id' = '32000000-0000-4000-8000-000000000001')
    or jsonb_array_length(m #> '{graph,edges}') <> 0
    or m #>> '{progress,state,current}' <> '32000000-0000-4000-8000-000000000003'
    or exists (select from public.nodes where id = '32000000-0000-4000-8000-000000000001')
    or exists (select from public.node_steps where id = '33000000-0000-4000-8000-000000000001')
  then raise exception 'A retired phase is still visible %', m; end if;
end;
$$;
select pg_temp.as_user('30000000-0000-4000-8000-000000000002');
do $$
begin
  if public.get_map('31000000-0000-4000-8000-000000000001') #>> '{progress,state,current}'
    <> '32000000-0000-4000-8000-000000000003' then
    raise exception 'B''s cat stayed on a retired phase';
  end if;
end;
$$;
reset role;
do $$
begin
  if (select retired_at from public.nodes where id = '32000000-0000-4000-8000-000000000001') is null
    or not exists (select from public.task_progress where task_id = '33000000-0000-4000-8000-000000000001')
  then raise exception 'Retirement deleted history'; end if;
end;
$$;
set local role authenticated;
select pg_temp.as_user('30000000-0000-4000-8000-000000000001');
do $$
declare
  m jsonb;
begin
  perform public.save_graph('31000000-0000-4000-8000-000000000001', 5, pg_temp.draft('reordered'),
    '35000000-0000-4000-8000-000000000032');
  m := public.get_map('31000000-0000-4000-8000-000000000001');
  if m #>> '{graph,nodes,0,id}' <> '32000000-0000-4000-8000-000000000001'
    or m #>> '{progress,nodes,0,steps,1,checked}' <> 'true' or jsonb_array_length(m #> '{graph,edges}') <> 2
  then raise exception 'Restoring the phase lost its credit %', m; end if;
end;
$$;
select 'ok 10 - Reorders, renames, retirement and restoration keep IDs and each player''s credit' as tap;

do $$
declare
  v_name text;
begin
  foreach v_name in array array['too_many_nodes', 'too_many_edges', 'bad_id', 'xp_high', 'xp_fraction',
    'phase_challenge', 'script_link', 'blank_title', 'long_title', 'duplicate_id', 'no_position',
    'steps_object', 'wrong_map_id'] loop
    perform pg_temp.expect_error(format('select public.save_graph(%L, 6, pg_temp.draft(%L), gen_random_uuid())',
      '31000000-0000-4000-8000-000000000001', v_name), 'PT422', 'INVALID_GRAPH');
  end loop;
  foreach v_name in array array['self_edge', 'duplicate_edge', 'missing_endpoint', 'bad_endpoint'] loop
    perform pg_temp.expect_error(format('select public.save_graph(%L, 6, pg_temp.draft(%L), gen_random_uuid())',
      '31000000-0000-4000-8000-000000000001', v_name), 'PT422', 'INVALID_EDGE');
  end loop;
  perform pg_temp.expect_error(format('select public.save_graph(%L, 6, pg_temp.m1(), null)',
    '31000000-0000-4000-8000-000000000001'), 'PT422', 'INVALID_REQUEST');
  if (select revision from public.roadmaps where id = '31000000-0000-4000-8000-000000000001') <> 6 then
    raise exception 'An invalid draft changed the revision';
  end if;
end;
$$;
select 'ok 11 - Invalid drafts fail with a stable code and leave the revision unchanged' as tap;

do $$
declare
  r1 jsonb := public.save_graph('31000000-0000-4000-8000-000000000001', 6,
    jsonb_set(pg_temp.draft('reordered'), '{title}', '"Retry"'), '35000000-0000-4000-8000-000000000040');
  r2 jsonb := public.save_graph('31000000-0000-4000-8000-000000000001', 6,
    jsonb_set(pg_temp.draft('reordered'), '{title}', '"Retry"'), '35000000-0000-4000-8000-000000000040');
  r3 jsonb := public.create_map(pg_temp.m2(), '{}', '35000000-0000-4000-8000-000000000020');
begin
  if r1 <> r2 or r1 ->> 'revision' <> '7'
    or (select revision from public.roadmaps where id = '31000000-0000-4000-8000-000000000001') <> 7
    or r3 ->> 'mapId' <> '31000000-0000-4000-8000-000000000002' or (select count(*) from public.roadmaps) <> 2
  then raise exception 'A retry was applied twice % % %', r1, r2, r3; end if;
end;
$$;
select pg_temp.expect_error($q$select public.save_graph('31000000-0000-4000-8000-000000000001', 7,
  pg_temp.draft('reordered'), '35000000-0000-4000-8000-000000000040')$q$, 'PT409', 'REQUEST_CONFLICT');
-- Receipts belong to one account. B may use the same request ID for its own save.
select pg_temp.as_user('30000000-0000-4000-8000-000000000002');
do $$
begin
  if public.save_graph('31000000-0000-4000-8000-000000000001', 7, pg_temp.draft('reordered'),
       '35000000-0000-4000-8000-000000000040') ->> 'revision' <> '8' then
    raise exception 'Request IDs were shared between accounts';
  end if;
end;
$$;
select 'ok 12 - A retried request returns its first result and a reused ID with new input conflicts' as tap;

reset role;
select private.set_beta_admission('30000000-0000-4000-8000-000000000002', false, 'Pause B');
set local role authenticated;
select pg_temp.expect_error($q$select public.get_map('31000000-0000-4000-8000-000000000001')$q$, 'PT403', 'FORBIDDEN');
select pg_temp.expect_error($q$select public.save_graph('31000000-0000-4000-8000-000000000001', 8,
  pg_temp.m1(), gen_random_uuid())$q$, 'PT403', 'FORBIDDEN');
do $$
begin
  if exists (select from public.roadmaps) or exists (select from public.nodes) or exists (select from public.map_progress)
    or exists (select from public.item_checks) or exists (select from public.task_plans)
  then raise exception 'A revoked player kept access'; end if;
end;
$$;
reset role;
do $$
begin
  if not exists (select from public.item_checks where user_id = '30000000-0000-4000-8000-000000000002')
    or not exists (select from public.task_plans where user_id = '30000000-0000-4000-8000-000000000002')
  then raise exception 'Revocation deleted saved progress'; end if;
end;
$$;
delete from auth.users where id = '30000000-0000-4000-8000-000000000001';
do $$
begin
  if exists (select from public.roadmaps) or exists (select from public.nodes) or exists (select from public.node_steps)
    or exists (select from public.edges) or exists (select from public.map_progress)
    or exists (select from public.roadmap_members)
    or exists (select from private.commands where user_id = '30000000-0000-4000-8000-000000000001')
  then raise exception 'Deleting the owner left roadmap data'; end if;
end;
$$;
select 'ok 13 - Revocation hides roadmaps without deleting progress and deleting the owner removes their maps' as tap;
rollback;
