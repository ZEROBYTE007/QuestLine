global.window={setTimeout:()=>0,setInterval:()=>0};global.localStorage={setItem:(k,v)=>global.saved=v,getItem:()=>global.saved??null}
const assert=require('node:assert/strict')
let b=require('esbuild').buildSync({stdin:{contents:"export * from './src/store/activity';export * from './src/store/profile';export * from './src/store/inbox';export * from './src/race';export * from './src/world';export * from './src/store/useGameStore';export * from './src/store/history';export * from './src/store/progress';export * from './src/components/map/tasks';export * from './src/components/social/useSocial';export {migrate} from './src/store/migration'",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false})
const mod={};new Function('module','require',b.outputFiles[0].text)(mod,require);const out=mod.exports
const {useGame,active,tasks,studioStep,studioRemember,qRemove,upgrade,openThread,send}=out
useGame.getState().switchMode(true)
let s=useGame.getState,g=()=>s().game,m=()=>active(g()),f=s().finish,n=m().nodes
assert.deepEqual(n.slice(0,4).map(p=>tasks(m(),p).filter(t=>t.done).length),[4,4,2,0])
const savedDays=g().activityDays
const year=out.activityYear({635:{xp:50,tasks:1},636:{xp:50,tasks:1},637:{xp:100,tasks:2},1000:{xp:0,tasks:1}},1000)
assert.deepEqual([year.cells.length,year.active,year.longest,year.totalXP,year.totalTasks],[365,3,2,150,4])
assert.equal(year.cells.at(-1).level,1)
const dated={day:636,xp:50,key:'same'}
const migrated=upgrade({...g(),activityDays:undefined,maps:[{nodes:[{award:dated},{parts:{a:dated}}]}]})
assert.deepEqual(migrated.activityDays[636],{xp:50,tasks:1})
f(n[2].id+':2')
assert.deepEqual((out.flushSave(),JSON.parse(saved)).activityDays[g().lastDay],{xp:g().daily,tasks:1})
assert(!upgrade((out.flushSave(),JSON.parse(saved))).maps[0].nodes[2].done)
f(n[7].id);assert.equal(m().current,n[3].id);f(n[7].id);assert.equal(m().current,n[2].id);f(n[2].id+':2');assert.equal(g().xp,840);assert.equal(g().daily,240)
assert.deepEqual(g().activityDays,savedDays)
console.log('Passed: activity year, streak gaps, XP cap, migration, persistence and undo')
f(n[8].id);assert.equal(m().current,n[3].id);f(n[8].id);assert.equal(m().current,n[2].id)
f(n[1].id+':1');assert.equal(m().current,n[1].id);f(n[1].id+':1');assert.equal(m().current,n[2].id)
s().set({page:'Studio'});let before=m(),after=qRemove(g(),n[1].id);studioRemember(g(),after,'delete node');s().set({game:after});assert.equal(m().nodes.length,8);studioStep(false);assert.equal(m(),before);studioStep(true);assert.equal(m().nodes.length,8);studioStep(false);s().map({edges:m().edges.slice(1)});studioStep(false);assert.equal(m(),before);studioStep(true);assert.equal(m().edges.length,before.edges.length-1)
openThread('Chloe');send('test');assert.equal((out.flushSave(),JSON.parse(saved)).social.threads.find(t=>t.id==='Chloe').items.at(-1).text,'test')
console.log('Passed: task reversal, XP, persistence, cat movement, delete, disconnect, undo, redo, DM')

const {parse,blueprint,team,cats,nearby,canEdit}=out
const startMap=m(),startXP=g().xp
for(const mode of ['Solo','Duo','Trio','Quad','Custom']){
 const draft=parse('# Javascript\n## Async\n- Await promises\n- Use fetch\n## Testing\n- Test a failure\nBoss: Publish'),t=team(mode)
 assert.equal(draft.nodes.length,6);assert.equal(draft.edges.length,5)
 const j=g().maps.length
 s().save({active:j,maps:[...g().maps,draft],teams:{...g().teams,[draft.id]:t}})
 assert.equal(g().squad.mode,mode)
 assert.equal(g().social.threads.some(t=>t.group),mode!=='Solo')
 assert.equal(tasks(m(),m().nodes[0]).length,2)
 if(mode!=='Solo'){
 openThread('Squad');send('private '+mode)
 s().save({squad:{...g().squad,members:[out.person('Alex')],owner:'Alex'}})
 assert.equal(canEdit(g()),false)
 assert.equal(cats(g()).length,1)
 }
 s().save({active:0});assert.equal(m(),startMap)
 assert(!g().social.threads.some(t=>t.items.some(i=>i.text==='private '+mode)))
 s().save({active:j})
 if(mode!=='Solo')assert.equal(g().social.threads.find(t=>t.group).items[0].text,'private '+mode)
 s().save({squad:team()})
 assert.equal(g().social.threads.some(t=>t.group),false)
 assert.equal(g().xp,startXP);assert.equal(m(),draft)
 s().save({active:0})
}
const c=parse('Phase,Quest,Resource\nData,"Rows, columns",https://example.org\nData,Types,javascript:alert(1)')
assert.equal(c.nodes[1].title,'Rows, columns');assert.equal(c.nodes[2].resource,'')
const rt=parse(JSON.stringify(blueprint(c)));assert.equal(rt.edges.length,2);assert.notEqual(rt.id,c.id)
assert.throws(()=>parse('{"nodes":[]}'));assert.throws(()=>parse('{"nodes":[{"kind":"Phase","id":"p","title":"ok"}],"edges":[{}]}'))
s().map({paused:true});f(n[8].id);assert.equal(g().xp,startXP)
assert.equal(nearby(g()).length,10)
console.log('Passed: all five modes, isolated group threads, leaving, permissions, XP retention, CSV, Markdown, JSON roundtrip, rejected inputs, pause and rivals')

const {race,selectMode,requestReply}=out
const sample={...g(),xp:915,friends:['Chloe','Sam','Alex'],squad:team('Solo'),requests:['Haru20'],blocked:[]}
const r=race(sample,'Friends')
assert.equal(r.mine,1);assert.equal(r.max,1200);assert.equal(r.gap,105)
assert.deepEqual(r.rows.map(x=>x.name),['Alex','You','Chloe','Sam'])
assert.equal(race({...sample,xp:1050},'Friends').mine,0)
assert.equal(race({...sample,xp:710},'Friends').mine,2)
assert.equal(race({...sample,xp:1250},'Friends').max,2400)
assert.equal(race({...sample,blocked:['Alex']},'Friends').mine,0)
assert.equal(requestReply(sample,'Haru20',true).friends.length,4)
assert.equal(requestReply(sample,'Haru20',false).friends.length,3)
const trio=selectMode(sample.squad,'Trio').squad
assert.equal(trio.limit,3);trio.members.push(out.person('Alex'));trio.pending.push('Chloe')
assert.equal(selectMode(trio,'Duo').dialog,'capacity')
assert.equal(selectMode(trio,'Solo').dialog,'leave')
assert.equal(selectMode(trio,'Quad').squad.limit,4)
assert.deepEqual(selectMode(trio,'Quad').squad.members,trio.members)
console.log('V5.1 race scale, ranks, friend requests, and group capacity checks passed')

const {awardProfile, equip, wardrobe, playerId, matchesPlayer, simulateIncoming, resolveMessage, clearHistory} = out
assert.match(g().profile.id, /^[A-Z0-9]{10}$/)
assert.equal(matchesPlayer('Alex', playerId('Alex').toLowerCase()), true)
assert.equal(matchesPlayer('Chloe','@chlo'), true)
assert.equal(g().profile.coins, 50, 'undoing and repeating a quest pays only once')
const nextDay = {...g(), lastDay:g().lastDay + 1, daily:249}
assert.equal(awardProfile(nextDay).profile.coins,50)
assert.equal(awardProfile({...nextDay,daily:250}).profile.coins,100)
const bell = wardrobe.find(i => i.name === 'Sunbell')
const bought = equip(g().profile,bell)
assert.equal(bought.coins,0)
assert.equal(equip(bought,bell).coins,0)
assert.equal(equip(bought,wardrobe.find(i=>i.name==='Crown')),bought)
assert.equal(bought.outfit.collar,'Sunbell')
const dm = () => g().social.threads.find(t=>t.id==='Rin20')
simulateIncoming('Rin20','message')
assert.equal(dm(),undefined)
s().updateProfile({messages:'Message requests'})
simulateIncoming('Rin20','message')
const request = g().profile.messageRequests[0]
assert.equal(request.author,'Rin20')
resolveMessage(request,true)
resolveMessage(request,true)
assert.equal(dm().items.length,1)
s().updateProfile({messages:'Nobody'})
simulateIncoming('Rin20','message')
assert.equal(dm().items.length,1)
clearHistory('Rin20')
assert.equal(dm().items.length,0)
assert(g().social.threads.some(t=>t.items.length))
const maps = g().maps
clearHistory()
assert(g().social.threads.every(t=>!t.items.length && !t.unread))
assert(Object.values(g().chatLog).flat().every(t=>!t.items.length))
assert.equal(g().maps,maps)
console.log('V5.2 daily rewards, cosmetics, player search, permissions and chat clearing passed')

// Sharing a feed post must never fall back to the open conversation.
const {shareRecipients, sharePost} = out
const post = {...g().social.posts[0], kind:'Proof'}
s().save({friends:['Alex','Chloe','Haru20'], blocked:['Sam'], squad:team('Trio','Study group')})
openThread('Alex')
const threadFor = id => g().social.threads.find(t => t.id === id)
const original = g().social
assert.equal(shareRecipients(g()).has('Sam'),false)
assert.equal(shareRecipients(g()).has('Haru20'),true)
assert.equal(threadFor('Haru20'),undefined)
assert.equal(sharePost(post,[]),false)
assert.equal(sharePost(post,['Chloe','Sam']),false)
assert.equal(g().social,original)
assert.equal(sharePost(post,['Chloe','Haru20','Squad','Chloe']),true)
assert.equal(g().social.active,'Alex')
assert.equal(threadFor('Alex').items.length,0)
for(const id of ['Chloe','Haru20','Squad']){
  const messages = threadFor(id).items
  assert.equal(messages.length,1)
  assert.equal(messages[0].card.postId,post.id)
  assert.equal(messages[0].pinned,true)
}
assert.equal((out.flushSave(),JSON.parse(saved)).social.threads.find(t=>t.id==='Haru20').items.length,1)
assert.equal(sharePost(post,['Alex']),true)
assert.equal(threadFor('Alex').items.length,1)
assert.equal(threadFor('Chloe').items.length,1)
console.log('Share picker routing, new DMs, blocked recipients and duplicate handling passed')

// Deleted bubbles and quoted previews disappear, but real replies and literal user text survive.
const {deleteMessage, deletePost, migrate} = out
openThread('Alex')
send('original')
const source = threadFor('Alex').items.at(-1)
send('reply', undefined, 'You: original', source.id)
deleteMessage('Alex',source.id)
assert(!threadFor('Alex').items.some(x=>x.id===source.id))
assert.equal(threadFor('Alex').items.at(-1).text,'reply')
assert.equal(threadFor('Alex').items.at(-1).quote,undefined)
send('still typing',undefined,'You: original',source.id)
assert.equal(threadFor('Alex').items.at(-1).quoteId,undefined)
const oldThread = {id:'Notes',title:'Personal notes',group:false,unread:0,items:[
  {...source,text:'Message deleted',deleted:true,pinned:true},
  {...source,id:'reply',text:'keep',quote:'Message deleted',quoteId:source.id},
  {...source,id:'real',text:'Message deleted'},
]}
const oldSave = structuredClone(g())
oldSave.social.threads = [oldThread]
oldSave.social.active = 'Notes'
oldSave.chatLog = {older:[oldThread]}
const restored = migrate(oldSave)
for (const t of [restored.social.threads[0], restored.chatLog.older[0]]) {
  assert.deepEqual(t.items.map(i=>i.id),['reply','real'])
  assert.equal(t.items[0].quote,undefined)
  assert.equal(t.items[0].quoteId,undefined)
}

const own = {...post,id:'own-tip',author:'You',kind:'Suggestion',text:'my tip'}
out.updateSocial({posts:[own,...g().social.posts],interactions:{...g().social.interactions,[own.id]:{liked:true,comments:['Nice!']}}})
assert.equal(deletePost(post.id),false)
assert.equal(sharePost(own,['Alex','Chloe']),true)
const shared = threadFor('Alex').items.at(-1)
send('thanks',undefined,'You: my tip',shared.id)
s().save({chatLog:{older:[{...oldThread,items:[shared]}]}})
assert.equal(deletePost(own.id),true)
assert.equal(deletePost(own.id),false)
assert.equal(g().social.interactions[own.id],undefined)
assert.equal(threadFor('Alex').items.at(-1).text,'thanks')
assert.equal(threadFor('Alex').items.at(-1).quote,undefined)
assert.equal(g().chatLog.older[0].items.length,0)
assert(g().social.threads.every(t=>!t.items.some(i=>i.card?.postId===own.id)))
assert(threadFor('Chloe').items.some(i=>i.card?.postId===post.id))
const xpBefore = g().xp
const proof = {name:'You',title:'Boss',detail:'My proof',respect:0}
s().save({proofs:[proof,{...proof,name:'Alex'}]})
assert.equal(deletePost('proof-1'),false)
assert.equal(deletePost('proof-2'),true)
out.flushSave()
const reloaded = migrate(JSON.parse(saved))
assert(!reloaded.social.posts.some(p=>p.id===own.id))
assert.equal(reloaded.proofs.length,2)
assert.equal(reloaded.proofs[0].hiddenFromFeed,true)
assert.equal(reloaded.proofs[0].detail,proof.detail)
assert.equal(reloaded.xp,xpBefore)
console.log('Post ownership, shared cards, proof history, saved chat deletion and reply cleanup passed')
