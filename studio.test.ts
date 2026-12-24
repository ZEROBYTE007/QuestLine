import assert from 'node:assert/strict'
import { node } from './src/data/mockData'
import { loadGame, freshGame, saveKey, demoKey } from './src/store/migration'
import { gameWriter } from './src/store/persistence'
import { active, useGame } from './src/store/useGameStore'
import { studioStep, reorderStudio } from './src/store/history'
import { tasks } from './src/components/map/tasks'
import { indexMap, createNode, positionsFor, vacant, arrangeMap, connect, moveQuest, width,height } from './src/components/roadmap/layout'
import { parse, blueprint } from './src/world'
import type { Roadmap } from './src/types/game'

function migration() {
  const old = {...freshGame(true), demo:false}
  old.version='5.7'
  old.lifetimeXp=12345
  old.profile.coins=740
  old.profile.wallet=[{day:old.lastDay,label:'Goal',amount:50}]
  old.profile.goalDays=11
  old.seasonNumber=2
  old.seasonHistory=[{number:1,rank:'Silver III',xp:1000,peak:1000,tasks:10,gold:100,bosses:1,ended:old.lastDay-28}]
  old.recapSeenThrough=1
  old.profile.name='Original'
  old.profile.tourDone=true
  old.proofs[0].image='idb:unchanged'
  const other=structuredClone(old)
  other.demo=true
  other.lifetimeXp=23001
  other.profile.name='Demo'
  const a=JSON.stringify(old),b=JSON.stringify(other)
  const keys=['questline.v5.7','questline.v5.7.demo']
  localStorage.setItem(keys[0],a)
  localStorage.setItem(keys[1],b)
  for(const [demo,expected] of [[false,old],[true,other]] as const) {
    const result=loadGame(()=>localStorage,demo)
    assert.equal(result.original,null)
    assert.equal(result.game.version,'5.8')
    assert.equal(result.game.demo,demo)
    for(const field of ['profile','seasonNumber','lifetimeXp','xp','seasonHistory','seasonPeak','seasonTasks','seasonGold','seasonBosses','maps','activityDays','proofs','streak','daily','social'] as const)
      assert.deepEqual(JSON.parse(JSON.stringify(result.game[field])),JSON.parse(JSON.stringify(expected[field])),field)
    const writer=gameWriter(result,warning=>assert.equal(warning,''))
    writer.schedule(result.game,true)
    writer.retire()
    assert.equal(loadGame(()=>localStorage,demo).game.lifetimeXp,expected.lifetimeXp)
  }
  assert.equal(localStorage.getItem(keys[0]),a)
  assert.equal(localStorage.getItem(keys[1]),b)
  for(const key of [...keys,saveKey,demoKey])localStorage.removeItem(key)
}
export function verifyStudio() {
  const state=useGame.getState
  const before=state()
  const baseline=new Map(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)!)
    .map(key=>[key,localStorage.getItem(key)!]))
  localStorage.clear()
  migration()
  for(const [key,value] of baseline)localStorage.setItem(key,value)
  const game={...freshGame(true),demo:false}
  useGame.setState({game, page:'Studio', dialog:'',selected:''})
  const current=()=>active(state().game)
  const map=current()
  const phase=map.nodes[0], second=map.nodes[1]
  reorderStudio(phase.id,second.id)
  assert.equal(current().nodes[0].id,second.id)
  studioStep(false)
  assert.equal(current().nodes[0].id,phase.id)
  const draft=createNode(map,'Quest',phase.id)
  state().map({nodes:draft.nodes,edges:draft.edges})
  assert.equal(indexMap(current()).owner.get(draft.n.id)?.id,phase.id)
  assert(!current().nodes[0].done)
  assert(tasks(current(),current().nodes[0]).some(n=>n.id===draft.n.id))
  state().patch(draft.n.id,{title:'Edit',challenge:true,proofType:'link',notes:'Keep these notes',optional:true,resources:['https://example.org/2'],mobile:{x:301,y:705}})
  const q=current().nodes.at(-1)!
  const updated=moveQuest(current(),q,second)!
  state().map(updated)
  assert.equal(indexMap(current()).owner.get(q.id)?.id,second.id)
  assert.equal(state().game.lifetimeXp,game.lifetimeXp)
  studioStep(false)
  assert.equal(indexMap(current()).owner.get(q.id)?.id,phase.id)
  studioStep(true)
  const moved=current()
  const disconnected={...moved,edges:moved.edges.filter(e=>e.target!==q.id)}
  assert(indexMap(disconnected).loose.has(q.id))
  const link=connect(disconnected,{source:second.id,target:q.id})!
  assert(!indexMap({...moved,edges:link}).loose.has(q.id))
  assert(!connect(moved,{source:q.id,target:q.id}))
  assert(!connect(moved,{source:second.id,target:q.id}))
  const replaced=connect(moved,{source:phase.id,target:q.id},moved.edges.at(-1)!.id)!
  assert.equal(replaced.length,moved.edges.length)
  assert.equal(indexMap({...moved,edges:replaced}).owner.get(q.id)?.id,phase.id)
  state().patch(q.id,{position:{x:904,y:725}})
  const manual=current()
  const encoded=parse(JSON.stringify(blueprint(manual))).nodes.at(-1)!
  for(const field of ['notes','resources','proofType','challenge','optional','position','mobile'] as const)assert.deepEqual(encoded[field],manual.nodes.at(-1)![field])
  state().map({nodes:arrangeMap(manual)})
  assert.notDeepEqual(current().nodes.at(-1)!.position,{x:904,y:725})
  studioStep(false)
  assert.equal(current(),manual)
  studioStep(true)
  assert.notEqual(current(),manual)
  for(const kind of ['Boss','Phase'] as const) {
    const draft=createNode(current(),kind,second.id)
    assert.equal(draft.n.kind,kind)
    assert.equal(draft.edges.at(-1)!.source,second.id)
  }
  assert.notDeepEqual(vacant({x:1,y:2},[{x:1,y:2}]),{x:1,y:2})
  const nodes=Array.from({length:300},(_,i)=>node(i%10===0?'Phase':'Quest','Node '+i,0,0))
  const large:Roadmap={...map,nodes,current:nodes[0].id,edges:nodes.slice(1).map((n,i)=>({
    id:String(i),source:nodes[i-i%10].id,target:n.id,
  }))}
  const start=performance.now()
  const arranged={...large,nodes:arrangeMap(large)}
  assert.equal(indexMap(arranged).loose.size,0)
  for(const mobile of [true,false]){
    const positions=[...positionsFor(arranged,mobile).values()]
    assert.equal(positions.length,300)
    for(const [i,p] of positions.entries())
      assert(positions.slice(i+1).every(q=>Math.abs(p.x-q.x)>=width||Math.abs(p.y-q.y)>=height))
  }
  assert.equal(parse(JSON.stringify(blueprint(arranged))).nodes.length,300)
  const elapsed=Math.round(performance.now()-start)
  useGame.setState(before)
  console.log('V5.8 migration, mode isolation, node edits, links, move, layout history, JSON and 300-node checks passed ('+elapsed+' ms for large-map checks)')
}
