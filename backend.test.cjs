// Run with npm run test:b01. Exercise the real TS adapters in Node without DOM or cloud credentials.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { buildSync } = require('esbuild')
const source = buildSync({
  stdin: {
    contents: [
      "export * from './src/backend/graph'",
      "export {editChecklist} from './src/backend/steps'",
      "export * from './src/backend/local'",
      "export * from './src/backend/memory'",
      "export {node} from './src/data/mockData'",
      "export {personalGame, freshGame, loadGame, migrate, saveKey} from './src/store/migration'",
      "export {newProfile} from './src/store/profile'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  platform: 'node', bundle: true, format: 'cjs', write: false,
}).outputFiles[0].text
const mod = {}
new Function('module', 'require', source)(mod, require)
const {
  identifySteps, splitMap, joinMap, emptyProgress, editChecklist, localAdapter, createFixture, memoryBackend,
  node, personalGame, freshGame, loadGame, migrate, saveKey, newProfile,
} = mod.exports

const json = value => JSON.parse(JSON.stringify(value))
const command = (taskId, revision = 0) => ({ mapId: 'map', taskId, revision })
function fixture() {
  const phase = {
    ...node('Phase', 'Fundamentals', 100, 100, 5, 100), id:'phase',
    steps:['Read', 'Read'], checked:[false, false], stepDue:{0:0, 1:4},
  }
  const quest = {
    ...node('Quest', 'Practice', 100, 240, 2, 50), id:'quest',
    steps:['Plan', 'Write'], checked:[true, false], notes:'Private notes',
    source:{page:3, text:'Source excerpt'}, resources:['https://example.org/docs'],
  }
  const boss = {...node('Boss', 'Demo', 320, 100, 7, 100), id:'boss', proofType:'text'}
  const map = {
    id:'map', title:'Study', category:'Tech', level:'Beginner', hours:2, days:7,
    imported:true, pdfName:'private.pdf', current:phase.id, nodes:[phase,quest,boss],
    edges:[
      {id:'link',source:'phase',target:'quest',sourceHandle:'branch',targetHandle:'leaf'},
      {id:'next',source:'phase',target:'boss'},
    ],
  }
  return personalGame({...newProfile(), id:'A', goal:100},map)
}

function pair() {
  const server = memoryBackend(createFixture('A',fixture()))
  server.addMember('B')
  return {server, a:server.connect('A'), b:server.connect('B')}
}

test('pure split and reconstruction keep content separate from private metadata', () => {
  const original = fixture().maps[0]
  const copy = structuredClone(original)
  const map = identifySteps(original)
  const first = splitMap(map,'A')
  assert.deepEqual(splitMap(map,'A'), first)
  const {graph,progress} = first
  assert.equal(new Set(graph.nodes.flatMap(n => n.steps.map(s => s.id))).size,7)
  assert.doesNotMatch(JSON.stringify(graph), /"done"|"checked"|"award"|"current"|Private notes|private.pdf|Source excerpt/)
  assert.deepEqual(json(joinMap(graph,progress)),json(map))
  const other = joinMap(graph, emptyProgress(graph,'B'))
  assert.equal(other.nodes[1].notes,undefined)
  assert.equal(other.nodes[1].source,undefined)
  assert.equal(other.pdfName,undefined)
  assert.deepEqual(other.nodes[1].checked,[false,false])
  assert.deepEqual(other.nodes[1].resources,['https://example.org/docs'])
  other.nodes[1].resources.push('another resource')
  graph.nodes[0].position.x = 888
  progress.nodes[1].source.text = 'edited'
  assert.deepEqual(original,copy)
  assert.deepEqual(map.nodes[1].resources,['https://example.org/docs'])
  assert.throws(() => joinMap(graph,{...progress,mapId:'other'}),/WRONG_MAP/)
})

test('two members, repeated labels, reordered steps, persisted credits and independent undo', async () => {
  const {server,a,b} = pair()
  const {graph} = await a.fetchMap('map')
  const [read,again] = graph.nodes[0].steps
  const beforeB = await b.fetchMap('map')
  assert.deepEqual(beforeB.graph,graph)
  const paid = await a.completeTask(command(read.id))
  const award = paid.progress.nodes[0].steps[0].award
  assert.equal(award.xp,50)
  assert.ok(award.key)
  await a.completeTask(command(read.id))
  assert.equal((await a.loadSession()).xp,50)
  assert.deepEqual(await b.fetchMap('map'),beforeB)
  assert.equal((await b.loadSession()).xp,0)

  await a.completeTask(command('quest'))
  assert.deepEqual(await a.loadSession(),{playerId:'A',xp:100,lifetimeXp:100,coins:50})
  graph.nodes[0].steps.reverse()
  graph.nodes[0].steps[1].title = 'Read again'
  graph.nodes[1].steps.reverse()
  const saved = await a.saveGraph(graph)
  assert.equal(saved.graph.revision,1)
  assert.equal((await b.fetchMap('map')).progress.nodes[0].steps.some(s => s.checked),false)
  assert.equal((await b.loadSession()).coins,0)
  await assert.rejects(a.saveGraph(graph),/STALE_VERSION/)
  await assert.rejects(a.reopenTask(command(read.id)),/STALE_VERSION/)

  const persisted = json(server.snapshot())
  assert.equal(persisted.graphs.length,1)
  assert.equal(persisted.players.length,2)
  const reloaded = memoryBackend(persisted)
  const owner = reloaded.connect('A'), friend = reloaded.connect('B')
  const restored = await owner.fetchMap('map')
  const phase = restored.progress.nodes[0]
  assert.deepEqual(phase.steps.map(s => [s.id,s.checked,s.due]), [[again.id,false,4],[read.id,true,0]])
  assert.deepEqual(phase.steps[1].award,award)
  assert.equal(phase.steps[0].award,undefined)
  assert.deepEqual(joinMap(restored.graph,restored.progress).nodes[0].parts,{'phase:1':award})
  const friendDone = await friend.completeTask(command(again.id,1))
  assert.deepEqual(friendDone.progress.nodes[0].steps.map(s => s.checked),[true,false])
  assert.deepEqual(await owner.fetchMap('map'),restored)
  const undone = await owner.reopenTask(command('quest',1))
  assert.deepEqual(undone.progress.nodes[1].steps.map(s => s.checked),[false,true])
  await owner.reopenTask(command(read.id,1))
  await owner.reopenTask(command(read.id,1))
  assert.deepEqual(await owner.loadSession(),{playerId:'A',xp:0,lifetimeXp:0,coins:50})
  assert.equal((await friend.loadSession()).xp,50)
  assert.deepEqual(await friend.fetchMap('map'),friendDone)
})

test('boss proof, chapter position and reward are private to the completing player', async () => {
  const {a,b,server} = pair()
  const {graph} = await a.fetchMap('map')
  for (const step of graph.nodes[0].steps) await a.completeTask(command(step.id))
  const completed = await a.completeTask(command('quest'))
  assert.equal(completed.progress.nodes[0].done,true)
  assert.equal(completed.progress.state.current,'boss')
  await assert.rejects(a.completeTask(command('boss')), /PROOF_REQUIRED/)
  const proof = {name:'You',title:'Demo',detail:'First takeaway.\nSecond takeaway.',respect:0}
  await a.completeTask({...command('boss'),proof})
  assert.equal((await a.loadSession()).xp,250)
  assert.equal((await b.fetchMap('map')).progress.state.current,'phase')
  assert.equal((await b.fetchMap('map')).progress.nodes[2].done,false)
  const [,owner] = server.snapshot().players[0]
  assert.equal(owner.game.proofs.length,1)
  assert.equal(server.snapshot().players[1][1].game.proofs.length,0)
  assert.doesNotMatch(JSON.stringify(await b.fetchMap('map')), /takeaway/)
})

test('sessions reject outsiders, bad edits, checklist XP and calls after sign-out', async () => {
  const {server,a,b} = pair()
  assert.throws(() => server.connect('outsider'),/FORBIDDEN/)
  const {graph} = await a.fetchMap('map')
  const original = structuredClone(graph)
  const badXp = structuredClone(graph)
  badXp.nodes[0].xp = -1
  await assert.rejects(a.saveGraph(badXp),/INVALID_NODE/)
  await assert.rejects(b.saveGraph(graph),/FORBIDDEN/)
  await assert.rejects(b.fetchMap('another-map'),/UNKNOWN_MAP/)
  await assert.rejects(a.completeTask(command(graph.nodes[1].steps[0].id)),/UNKNOWN_TASK/)
  await assert.rejects(a.completeTask(command('phase:0')), /UNKNOWN_TASK/)
  graph.edges[0].target = 'missing'
  await assert.rejects(a.saveGraph(graph),/INVALID_EDGE/)
  graph.edges = original.edges
  graph.nodes[0].steps[1].id = graph.nodes[0].steps[0].id
  await assert.rejects(a.saveGraph(graph),/INVALID_STEP_ID/)
  assert.deepEqual((await a.fetchMap('map')).graph,original)
  const notices = []
  const stop = b.subscribe(event => notices.push(event))
  await a.completeTask(command('quest'))
  assert.deepEqual(notices,[{mapId:'map',revision:0,kind:'progress'}])
  stop()
  await a.reopenTask(command('quest'))
  assert.equal(notices.length,1)
  b.subscribe(event => notices.push(event))
  await b.signOut()
  await a.saveGraph(original)
  assert.equal(notices.length,1)
  await assert.rejects(b.listFriends(),/SIGN_IN_REQUIRED/)
  await assert.rejects(b.fetchMap('map'),/SIGN_IN_REQUIRED/)
})

test('legacy V5.8 local save survives export, real loader and reorder with linked focus', async () => {
  const game = fixture()
  const target = {mapId:'map',id:'phase:0'}
  game.focus = {id:'clock',remaining:60000,total:60000,target}
  game.focusLog = [{id:'past',ended:1,date:1,seconds:60,target}]
  const {adapter, exportGame} = localAdapter(game)
  const {graph} = await adapter.fetchMap('map')
  const first = graph.nodes[0].steps[0].id
  await adapter.completeTask(command(first))
  graph.nodes[0].steps.reverse()
  await adapter.saveGraph(graph)
  const encoded = JSON.stringify(await exportGame())
  assert.equal(game.xp,0)
  assert.equal(game.maps[0].nodes[0].stepIds,undefined)
  const loaded = loadGame(() => ({
    getItem:key => key===saveKey ? encoded : null,
    setItem:() => assert.fail('valid save should not need recovery'),
  }))
  assert.equal(loaded.game.version,'5.8')
  assert.equal(loaded.game.focus.target.id,'phase:1')
  assert.equal(loaded.game.focusLog[0].target.id,'phase:1')
  const second = localAdapter(loaded.game)
  const restored = await second.adapter.fetchMap('map')
  assert.equal(restored.graph.revision,1)
  assert.equal(restored.graph.nodes[0].steps[1].id,first)
  await second.adapter.reopenTask(command(first,1))
  assert.equal((await second.adapter.loadSession()).xp,0)
  assert.equal((await localAdapter(freshGame(true)).adapter.loadSession()).xp,840)
})

test('Only the explicit demo contains sample progress, players and messages', () => {
  const clean = freshGame()
  assert.equal(clean.demo,false)
  assert.equal(clean.maps[0].vacant,true)
  const old = fixture()
  delete old.teams
  delete old.social
  delete old.stats
  for (const game of [clean, migrate(old)]) {
    assert.deepEqual([game.xp,game.daily,game.streak,game.lifetimeXp],[0,0,0,0])
    assert.deepEqual(Object.values(game.stats),[0,0,0,0])
    assert.deepEqual([...game.friends,...game.invites,...game.requests,...game.squad.members,...game.proofs,...game.social.posts],[])
    assert.deepEqual(game.social.threads.map(t => t.id),['Notes'])
  }
})

test('Studio checklist edits preserve repeated items and the pre-completion checks for undo', async () => {
  const game = fixture()
  const quest = game.maps[0].nodes[1]
  quest.steps = ['Repeat','Write','Repeat']
  quest.checked = [true,false,false]
  const local = localAdapter(game)
  await local.adapter.completeTask(command('quest'))
  const exported = await local.exportGame()
  const completed = exported.maps[0].nodes[1]
  const [first,write,second] = completed.stepIds
  Object.assign(completed,editChecklist(completed,['Repeat','Repeat','Write','Check']))
  assert.deepEqual(completed.stepIds.slice(0,3),[first,second,write])
  assert.equal(new Set(completed.stepIds).size,4)
  Object.assign(completed,editChecklist(completed,['Read','Repeat','Write','Check']))
  assert.equal(completed.stepIds[0],first)
  const {adapter} = localAdapter(json(exported))
  const {progress} = await adapter.reopenTask(command('quest'))
  assert.deepEqual(progress.nodes[1].steps.map(s => s.checked),[true,false,false,false])
  assert.equal((await adapter.loadSession()).xp,0)
})

test('map-scoped identity, local edit permission and invalid positional aliases', async () => {
  const g = fixture()
  const second = structuredClone(g.maps[0])
  second.id = 'other'
  g.maps.push(second)
  g.teams.other = {...g.squad, shared:true, owner:'Friend', editors:[]}
  const {adapter,exportGame} = localAdapter(g)
  const {graph} = await adapter.fetchMap('other')
  await assert.rejects(adapter.saveGraph(graph),/FORBIDDEN/)
  await adapter.completeTask({...command('quest'),mapId:'other'})
  const saved = await exportGame()
  assert.equal(saved.maps[0].nodes[1].done,false)
  assert.equal(saved.maps[1].nodes[1].done,true)
  assert.equal(saved.active,0)
  const invalid = fixture().maps[0]
  invalid.nodes[1].id = 'phase:0'
  assert.throws(() => identifySteps(invalid),/AMBIGUOUS_TASK/)
})

test('mixed V5.8 saves keep assigned IDs and reject corrupt identity metadata', () => {
  const legacy = fixture()
  legacy.maps[0].nodes[0].stepIds = ['one','two']
  const restored = migrate(json(legacy))
  assert.deepEqual(restored.maps[0].nodes[0].stepIds,['one','two'])
  assert.equal(restored.maps[0].nodes[1].stepIds,undefined)
  legacy.maps[0].nodes[1].stepIds = ['two','three']
  assert.throws(() => migrate(json(legacy)),/INVALID_STEP_ID/)
  legacy.maps[0].nodes[1].stepIds = ['missing']
  assert.throws(() => migrate(json(legacy)),/INVALID_STEPS/)
  legacy.maps[0].graphRevision = -1
  assert.throws(() => migrate(json(legacy)),/INVALID_REVISION/)
})
