import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { build } from 'esbuild'
import { authFixture } from '../supabase/pglite.mjs'

test('Weekly reports count late work on completion, undo it, and compare matching weekdays', async () => {
  const compiled=await build({stdin:{contents:[
    "export * from './src/productivity/week'",
    "export * from './src/productivity/challenges'",
  ].join('\n'),resolveDir:process.cwd()},bundle:true,write:false,format:'esm'})
  const mod=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'))
  const mon=mod.monday(21000)
  assert.equal(mod.monday(mon+6),mon)
  assert.equal(mod.monday(mon+7),mon+7)
  const c=mod.createChallenge('Read','Study',mon-1,['A chapter'])
  const done=mod.toggleDailyTask(c,0,0,mon)
  const game={activityDays:{[mon+1]:{xp:40,tasks:2}},challenges:[done],focusLog:[{date:mon,seconds:1500},{date:mon+7,seconds:900}]}
  assert.equal(mod.week(game,mon-7).checks,0)
  const current=mod.week(game,mon)
  assert.equal(current.checks,1)
  assert.equal(current.active,2)
  assert.equal(current.seconds,1500)
  assert.equal(current.xp,40)
  assert.equal(current.tasks,2)
  assert.equal(mod.week(game,mon,mon).xp,0)
  game.challenges=[mod.toggleDailyTask(done,0,0,mon+1)]
  assert.equal(mod.week(game,mon).checks,0)
  c.days[0][0].done=true
  game.challenges=[c]
  assert.equal(mod.week(game,mon-7).checks,1)
})

test('Home race sends only a goal summary and consented topic states, including Daily and Studio changes', async () => {
  const compiled=await build({stdin:{contents:[
    "export * from './src/online/race'",
    "export {freshGame,personalGame} from './src/store/migration'",
    "export {build} from './src/data/mockData'",
    "export {emptyProgress} from './src/backend/graph'",
    "export {createChallenge} from './src/productivity/challenges'",
  ].join('\n'),resolveDir:process.cwd()},bundle:true,write:false,format:'esm'})
  const mod=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'))
  const m=mod.build('Study')
  const me=mod.personalGame(mod.freshGame().profile,m)
  const id='Q123456789'
  m.nodes[0].notes='secret-note'
  m.nodes[1].resource='https://example.com/secret-resource'
  m.nodes[0].prompt='secret-prompt'
  me.proofs.push({name:'You',title:'secret-proof'})
  me.challenges=[mod.createChallenge('Practice','Tech',me.lastDay,['secret-task'])]
  me.challenges[0].days[0][0].done=true
  const graph=mod.invitationGraph(m)
  const guest=mod.homeMap({graph,progress:mod.emptyProgress(graph,'other')},'Q987654321')
  assert.equal(mod.shape(guest),mod.shape(m))
  m.party={code:id,id:graph.id,shape:mod.shape(m)}
  m.nodes[0].checked[0]=true
  const snapshot=mod.homeSnapshot(me,id)
  assert.equal(snapshot.tracks[graph.id].bits[0],'1')
  assert.equal(snapshot.summary.dailyList[0].count,1)
  assert.equal(snapshot.summary.dailyList[0].total,30)
  assert.doesNotMatch(JSON.stringify([graph,snapshot]),/secret-/)
  assert.deepEqual(mod.homeSnapshot(me,'different').tracks,{})
  assert.deepEqual(mod.readCards({bad:{summary:{xp:'broken'}}}),{})
  m.nodes[0].title='Different lesson'
  assert.deepEqual(mod.homeSnapshot(me,id).tracks,{})
})

// Run the same five database suites against the AWS migrations. The provider
// changes subject types and proof of mailbox ownership, never map or task IDs.
const fixture = authFixture.replaceAll('auth.users', 'auth."user"')
  .replace('id uuid primary key', 'id uuid primary key, email text, "createdAt" timestamptz default now()')
  .replace('id uuid primary key', 'id text primary key')
  .replace('deleted_at timestamptz', '"emailVerified" boolean generated always as (not is_anonymous) stored')
  .replace('returns uuid', 'returns text').replace(')::uuid', ')')
// Keep table DELETE and per-column INSERT/UPDATE privileges explicit.
const socialAccess = {
  comments:['body id post','','author created'],
  marks:['item kind value','value','author message post'],
  messages:['body id milestone post quoted room','body','author changed created'],
  posts:['body id kind outline photo title','','author created'],
  reads:['receipt room seen typing','receipt seen typing',null],
  rooms:['id members title','',null],
}
const tables = [], columns = []
for (const [name,[insert,update,del]] of Object.entries(socialAccess)) {
  const key = 'social_'+name
  for (const op of del?['DELETE','SELECT']:['SELECT']) tables.push('authenticated:public.'+key+':'+op)
  for (const [op,fields] of Object.entries({INSERT:insert,UPDATE:update}))
    if (fields) for (const field of fields.split(' ')) columns.push('authenticated:'+key+'.'+field+':'+op)
}
function adapt(sql) {
  return sql
    .replace('authenticated:public.season_results:SELECT,','authenticated:public.season_results:SELECT,'+tables.join(',')+',')
    .replace('authenticated:task_plans.due_on:INSERT,',columns.sort().join(',')+',authenticated:task_plans.due_on:INSERT,')
    .replace('authenticated:private.map_role,','authenticated:private.map_role,authenticated:private.social_circle,authenticated:private.social_me,')
    .replace('authenticated:public.start_season','authenticated:public.social_photo,authenticated:public.social_updates,authenticated:public.social_write,authenticated:public.start_season')
    .replaceAll('auth.users', 'auth."user"')
    .replace('authenticated:public.player_totals:SELECT,', 'authenticated:public.player_continuity:SELECT,authenticated:public.player_totals:SELECT,')
    .replace('authenticated:preferences.allow_invites:UPDATE,','authenticated:player_continuity.operation:UPDATE,authenticated:player_continuity.owner_id:INSERT,authenticated:player_continuity.receipts:UPDATE,authenticated:player_continuity.snapshot:UPDATE,authenticated:preferences.allow_invites:UPDATE,')
    .replace('authenticated:public.save_graph,','authenticated:public.save_continuity,authenticated:public.save_graph,')
    .replace('authenticated:public.bootstrap,', 'authenticated:public.admin_change,authenticated:public.admin_dashboard,authenticated:public.bootstrap,')
    .replace('authenticated:public.purchase_item,', 'authenticated:public.player_access,authenticated:public.purchase_item,')
    .replace('authenticated:public.reopen_task,', 'authenticated:public.race_board,authenticated:public.race_publish,authenticated:public.read_continuity,authenticated:public.read_notices,authenticated:public.reopen_task,')
    .replace('authenticated:public.start_season', 'authenticated:public.start_season,authenticated:public.username_availability')
    .replace('authenticated:public.get_map,', 'authenticated:public.friend_action,authenticated:public.friend_link,authenticated:public.friend_list,authenticated:public.friend_updates,authenticated:public.get_map,')
    .replace(/(auth.uid\(\) is distinct from '[\w-]+')::uuid/g, '$1::text')
    .replace(/([ab] constant) uuid :=/g, '$1 text :=')
    .replace(/pg_temp.id\('[ABCD]'\)/g, '$&::text')
}
test('Amplify Postgres follows the existing access, progress, rewards and security contracts', async t => {
  const db = new PGlite()
  try {
    await db.exec(fixture)
    for (const file of (await readdir('migrations')).filter(s => s.endsWith('.sql')).sort())
      await db.exec(await readFile('migrations/' + file, 'utf8'))
    for (const name of ['b02','b03','b04','b05','security']) {
      const sql = adapt(await readFile('supabase/tests/database/' + name + '.test.sql', 'utf8'))
      const rows = (await db.exec(sql)).flatMap(r => r.rows.map(row => row.tap)).filter(Boolean)
      assert.ok(rows.length > 1)
      assert.equal(rows.shift(), '1..' + rows.length)
      rows.forEach((row, i) => assert.ok(row.startsWith('ok ' + (i + 1) + ' - '), row))
      t.diagnostic(name + ': ' + rows.length + ' checks passed')
    }
    const actor = 'amplifyIdentityWithoutUuid'
    const other = 'secondAmplifyPlayer'
    for (const id of [actor, other]) {
      await db.query('insert into auth."user" (id) values ($1)', [id])
      await db.query("select private.set_beta_admission($1,true,'Fixture')", [id])
    }
    await db.exec("set role authenticated; set request.jwt.claim.sub = '" + actor + "'")
    const {rows} = await db.query('select public.bootstrap() as player')
    assert.equal(rows[0].player.profile.user_id, actor)
    assert.equal(rows[0].player.player.playerId, actor)
    const writeSave=(expected,raw,op)=>db.query('select public.save_continuity($1,$2,$3) as v',[expected,raw,op]).then(r=>r.rows[0].v)
    const readSave=()=>db.query('select public.read_continuity(true) as v').then(r=>r.rows[0].v)
    const op='00000000-0000-4000-8000-000000000001'
    const again='00000000-0000-4000-8000-000000000002'
    assert.equal((await writeSave(0,'{"private":1}',op)).revision,1)
    assert.equal((await writeSave(0,'{"private":1}',op)).revision,1)
    assert.equal((await writeSave(0,'{"private":2}',again)).conflict,true)
    await db.query("select public.read_notices(array['a','b','a'])")
    assert.deepEqual((await readSave()).receipts,['a','b'])
    assert.equal((await readSave()).revision,1)
    assert.equal((await readSave()).snapshot,'{"private":1}')
    await assert.rejects(writeSave(1,JSON.stringify({data:'a'.repeat(393216)}),again))
    await db.exec("set request.jwt.claim.sub = '" + other + "'")
    assert.equal((await readSave()).revision,0)
    assert.equal((await db.query('select * from public.player_continuity')).rows.length,0)
    assert.equal((await db.query("update public.player_continuity set receipts='{}' returning *")).rows.length,0)
    await assert.rejects(db.query('insert into public.player_continuity(owner_id) values ($1)',[actor]))
    await db.exec("set request.jwt.claim.sub = 'notApproved'")
    await assert.rejects(readSave(),/FORBIDDEN/)
    await db.exec("set request.jwt.claim.sub = '" + actor + "'")
    t.diagnostic('Private save isolation, receipts, admission, size limits, stale writes and repeat requests passed')
    // Exercise the payload produced by the online editor against real PostgreSQL.
    const bundle = await build({ entryPoints: ['src/backend/cloud.ts'], bundle: true, write: false, format: 'esm' })
    const { CloudAdapter } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
    const api = {
      async rpc(name, params) {
        if (name === 'create_map') {
          const { p_graph, p_state, p_request_id } = params
          await db.query('select public.create_map($1, $2, $3)', [p_graph, p_state, p_request_id])
        } else if (name === 'get_map') {
          const result = await db.query('select public.get_map($1) as map', [params.p_map_id])
          return result.rows[0].map
        } else assert.fail('Unexpected call ' + name)
      },
    }
    const owner = new CloudAdapter(actor, api)
    const map = await owner.createMap('Study plan', 'Academics', ['Review notes', 'Take a quiz'])
    assert.equal(map.progress.playerId, actor)
    assert.equal(map.graph.nodes.length, 2)
    assert.ok(map.graph.nodes.every(node => node.xp === 40))
    await db.exec("set request.jwt.claim.sub = '" + other + "'")
    await assert.rejects(new CloudAdapter(other, api).fetchMap(map.graph.id), /NOT_FOUND/)
    assert.deepEqual((await db.query('select public.bootstrap() as player')).rows[0].player.maps, [])
    t.diagnostic('Online roadmap creation and private map isolation passed for two Amplify player IDs')
    await db.exec(`reset role;
      insert into private.admins values ('${actor}');
      insert into auth."user"(id,email) values ('visitor','visitor@example.com'),('fresh','fresh@example.com');
      set role authenticated;`)
    const as = id => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
    const dashboard = async () => (await db.query("select public.admin_dashboard('visitor','all',0) as data")).rows[0].data
    const access = async () => (await db.query('select public.player_access() as data')).rows[0].data
    const change = (action,version,target='visitor') => db.query('select public.admin_change($1,$2,$3)',[action,target,version])
    await assert.rejects(dashboard(), /FORBIDDEN/)
    await assert.rejects(change('open','false'), /FORBIDDEN/)
    await assert.rejects(change('approve','0'), /FORBIDDEN/)
    await as('visitor')
    assert.equal((await access()).state,'pending')
    await as(actor)
    assert.equal((await access()).admin,true)
    assert.equal((await dashboard()).matches,1)
    await assert.rejects(change('suspend','0',actor), /FORBIDDEN/)
    await change('reject','0')
    await change('open','false')
    await assert.rejects(change('approve','0'), /STALE_VERSION/)
    await as('fresh')
    assert.deepEqual(await access(),{state:'approved',admin:false})
    await as('visitor')
    assert.equal((await access()).state,'rejected')
    for (const [action,state] of [['approve','approved'],['suspend','suspended'],['approve','approved'],['revoke','revoked']]) {
      await as(actor)
      await change(action,(await dashboard()).users[0].version)
      await as('visitor')
      assert.equal((await access()).state,state)
      if (state==='approved') await db.query('select public.bootstrap()')
      else await assert.rejects(db.query('select public.bootstrap()'), /FORBIDDEN/)
    }
    await as(actor)
    await change('close','true')
    assert.equal((await dashboard()).open,false)
    t.diagnostic('Admin checks passed for denial, search, review, stale decisions, suspend, restore, revoke and registration')
    const list = async () => (await db.query('select public.friend_list() as data')).rows[0].data
    const act = (action,target='',roadmap=null,id=crypto.randomUUID()) =>
      db.query('select public.friend_action($1,$2,$3,$4)',[action,target,roadmap,id])
    const profile = async () => (await db.query('select public.bootstrap() as data')).rows[0].data.profile
    const board = async () => (await db.query('select public.race_board() as data')).rows[0].data
    const source = crypto.randomUUID()
    const publish = mode => db.query('select public.race_publish($1,$2,$3,$4)',[mode,source,{xp:57},{[map.graph.id]:{spot:1}}])
    const link = (token,issue,id=crypto.randomUUID())=>db.query('select public.friend_link($1,$2,$3) as result',[token,issue,id])
    const changes = async (seen='')=>(await db.query('select public.friend_updates($1) as data',[seen])).rows[0].data
    const token=crypto.randomUUID()
    const checkName = async name=>(await db.query('select public.username_availability($1) as result',[name])).rows[0].result
    const saveName = (p,name)=>db.query("select public.save_profile($1,$2,$3,'Same Name',$4)",[p.handle,p.display_name,name,crypto.randomUUID()])
    const initial=await profile()
    for(const value of ['admin','a_dm1n','support','supp0rt_07','QuestLine','questline_support','official_quest1ine','player_abcdef123456']){
      assert.equal((await checkName(value)).status,'reserved',value)
      await assert.rejects(saveName(initial,value.toLowerCase()),/HANDLE_RESERVED/)
    }
    await assert.rejects(db.query("update public.profiles set handle='admin' where user_id=$1",[actor]),/HANDLE_RESERVED/)
    for(const value of ['a','with space','@@player','a'.repeat(25)]) assert.equal((await checkName(value)).status,'invalid')
    assert.equal((await checkName('supporter')).status,'available')
    await saveName(initial,'zerobyte')
    assert.equal((await checkName('@ZeroByte')).status,'own')
    const a = await profile()
    await link(token,true)
    await assert.rejects(link(token,false),/SELF_REQUEST/)
    await publish('start')
    await as(other)
    const second=await profile()
    const taken=await checkName('@ZeroByte')
    assert.equal(taken.status,'taken')
    assert.equal(new Set(taken.suggestions).size,3)
    for(const value of taken.suggestions)assert.equal((await checkName(value)).status,'available')
    await assert.rejects(saveName(second,'zerobyte'),/HANDLE_TAKEN/)
    await saveName(second,taken.suggestions[0])
    const b = await profile()
    assert.equal(a.display_name,b.display_name)
    await as(actor)
    assert.equal((await checkName(b.handle)).status,'taken')
    await as('visitor')
    await assert.rejects(checkName('zerobyte'), /FORBIDDEN/)
    await assert.rejects(changes(), /FORBIDDEN/)
    await assert.rejects(link(token,false), /FORBIDDEN/)
    await assert.rejects(board(), /FORBIDDEN/)
    await assert.rejects(publish('start'), /FORBIDDEN/)
    await assert.rejects(list(), /FORBIDDEN/)
    await assert.rejects(act('request',a.player_code), /FORBIDDEN/)
    await as(actor)
    assert.deepEqual(await list(),{requests:true,shareXp:false,people:[],maps:[]})
    await assert.rejects(act('request',a.player_code),/SELF_REQUEST/)
    await assert.rejects(act('request','@unavailable'),/UNAVAILABLE/)
    const before = await changes()
    assert.deepEqual(await changes(before.stamp),{stamp:before.stamp})
    await as(other)
    const redemption=crypto.randomUUID()
    await link(token,false,redemption)
    await link(token,false,redemption)
    await assert.rejects(link(token,false),/LINK_EXPIRED/)
    await as(actor)
    assert.equal((await changes(before.stamp)).board.people[0].state,'friends')
    await act('remove',b.player_code)
    const receipt = crypto.randomUUID()
    await act('request','@'+b.handle,null,receipt)
    await act('request','@'+b.handle,null,receipt)
    assert.deepEqual((await list()).people.map(p=>p.state),['sent'])
    await assert.rejects(act('accept',b.player_code),/INVALID_ACTION/)
    await as('fresh')
    await profile()
    assert.deepEqual((await list()).people,[])
    await assert.rejects(act('accept',a.player_code),/INVALID_ACTION/)
    await as(other)
    assert.deepEqual((await list()).people,[{state:'received',name:a.display_name,handle:a.handle,code:a.player_code,xp:null}])
    assert.deepEqual((await board()).cards,{})
    await act('accept',a.player_code)
    const write = (action,params) => db.query('select public.social_write($1,$2) as v',[action,params]).then(r=>r.rows[0].v)
    const feed = (room='',version='') => db.query('select public.social_updates($1,$2,$3) as v',['',version,{open:true,room,posts:15,messages:35}]).then(r=>r.rows[0].v)
    const post=crypto.randomUUID(), dm=crypto.randomUUID(), reply=crypto.randomUUID()
    const room=[a.player_code,b.player_code].sort().join('-')
    const tip={id:post,kind:'Suggestion',text:'Practice with a partner'}
    await write('post',tip)
    await write('post',tip)
    await write('send',{id:dm,room,text:'Welcome to chat'})
    await write('send',{id:dm,room,text:'Welcome to chat'})
    await as('fresh')
    assert.deepEqual((await feed(room)).social.posts,[])
    assert.deepEqual((await feed(room)).rooms,[])
    await assert.rejects(write('send',{id:crypto.randomUUID(),room,text:'no access'}))
    await assert.rejects(write('comment',{id:crypto.randomUUID(),post,text:'no access'}))
    await assert.rejects(write('mark',{id:post,kind:'like',on:true}))
    await assert.rejects(db.query('insert into public.social_posts(author,id,body,kind) values ($1,$2,$3,$4)',[a.player_code,crypto.randomUUID(),'forge','Update']))
    await as(actor)
    const snapshot=await feed(room)
    assert.equal(snapshot.social.posts.length,1)
    assert.equal(snapshot.social.messages.length,1)
    assert.equal(snapshot.rooms[0].unread,1)
    assert.equal((await feed(room,snapshot.version)).social,undefined)
    assert.equal(await write('delete',{id:post,kind:'post'}),false)
    await assert.rejects(write('edit',{id:dm,text:'forge'}))
    await write('mark',{id:post,kind:'like',on:true})
    await write('mark',{id:post,kind:'like',on:true})
    await write('mark',{id:post,kind:'save',on:true})
    await write('mark',{id:dm,kind:'emoji',value:'🔥',on:true})
    await write('comment',{id:crypto.randomUUID(),post,text:'Good idea'})
    await write('seen',{id:dm,room,receipt:true})
    assert.equal((await feed(room)).rooms[0].unread,0)
    await write('send',{room,id:reply,quote:dm,text:'Reply'})
    await write('edit',{id:reply,text:'Edited'})
    await write('share',{post,rooms:[{room,id:crypto.randomUUID()}]})
    const group=crypto.randomUUID()
    await write('group',{id:group,title:'Study buddies',members:[b.player_code]})
    await write('send',{room:group,id:crypto.randomUUID(),text:'Study now'})
    await as(other)
    const changed=await feed(room)
    assert.equal(changed.social.comments.length,1)
    assert.equal(changed.social.marks.length,2)
    assert.ok(changed.rooms.find(r=>r.id===room).read)
    assert.equal(changed.social.messages.find(m=>m.id===reply).body,'Edited')
    assert.equal(changed.social.messages.filter(m=>m.post===post).length,1)
    assert.equal((await feed(group)).social.messages.find(m=>m.room===group).body,'Study now')
    await write('delete',{id:dm,kind:'message'})
    await write('delete',{id:post,kind:'post'})
    const deleted=(await feed(room)).social
    assert.equal(deleted.comments.length+deleted.posts.length+deleted.marks.length,0)
    assert.equal(deleted.messages.filter(m=>m.room===room).length,1)
    await write('post',{...tip,id:crypto.randomUUID()})
    await as('visitor')
    await assert.rejects(feed(room),/FORBIDDEN/)
    await as(other)
    t.diagnostic('Social feed, chat, membership, owner checks, retries, receipts and cascades passed')
    const card=async () => (await board()).cards[a.player_code]
    assert.deepEqual((await card()).summary,{xp:57})
    assert.deepEqual((await card()).tracks,{})
    assert.equal((await list()).people[0].xp,null)
    const mid = map.graph.id
    await assert.rejects(act('invite',a.player_code,mid),/INVALID_ACTION/)
    await as(actor)
    await act('xp_on')
    await act('invite',b.player_code,mid)
    await assert.rejects(act('join',b.player_code,mid),/INVALID_ACTION/)
    await as(other)
    assert.equal((await list()).people[0].xp,0)
    const guest = new CloudAdapter(other, api)
    await assert.rejects(guest.fetchMap(mid),/NOT_FOUND/)
    assert.deepEqual((await card()).tracks,{})
    await act('join',a.player_code,mid)
    assert.equal((await card()).tracks[mid].spot,1)
    assert.equal((await guest.fetchMap(mid)).progress.playerId,other)
    await assert.rejects(act('withdraw',a.player_code,mid),/INVALID_ACTION/)
    await as(actor)
    await act('withdraw',b.player_code,mid)
    await as(other)
    await assert.rejects(guest.fetchMap(mid),/NOT_FOUND/)
    assert.deepEqual((await card()).tracks,{})
    await act('block',a.player_code)
    assert.deepEqual((await board()).cards,{})
    await as(actor)
    assert.deepEqual((await list()).people,[])
    assert.deepEqual((await feed(room)).rooms,[])
    assert.deepEqual((await feed(room)).social.posts,[])
    await assert.rejects(write('send',{id:crypto.randomUUID(),room,text:'blocked'}))
    await assert.rejects(act('request',b.player_code),/UNAVAILABLE/)
    await as(other)
    const blockedLink=crypto.randomUUID()
    await link(blockedLink,true)
    await as(actor)
    await assert.rejects(link(blockedLink,false),/UNAVAILABLE/)
    await as(other)
    await act('unblock',a.player_code)
    await as(actor)
    await publish('stop')
    await assert.rejects(publish('sync'),/SHARING_STOPPED/)
    await as(other)
    await act('requests_off')
    await as(actor)
    await assert.rejects(act('request',b.player_code),/UNAVAILABLE/)
    await assert.rejects(link(blockedLink,false),/LINK_EXPIRED/)
    t.diagnostic('Friend privacy, consent, retries, blocking and roadmap access checks passed')
  } catch (err) {
    t.diagnostic([err.detail, err.where, err.internalQuery].filter(Boolean).join(' '))
    throw err
  } finally {
    await db.close()
  }
})
