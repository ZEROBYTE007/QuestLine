import {useHomeRace} from './online/Home'
import {Choice} from './productivity/Choice'
import {manage} from './productivity/Maps'
import {inboxCount,matchesPlayer,playerId} from './store/profile'
import {Lobby,Picker,ModeGrid,ProfileCard,Comparison,ArenaRace} from './Lobby'
import {useState,useEffect} from 'react'
import {ListChecks,Users,ChevronDown,Plus,ArrowUpRight,ScrollText,Ellipsis,ArrowRight,UserRound,FileUp,GitFork,Sparkles,LayoutTemplate,PenTool,Check} from 'lucide-react'
import {useGame,active,rank} from './store/useGameStore'
import {CatAvatar} from './components/cat/CatAvatar'
import {build,templates,rivals,categories} from './data/mockData'
import {modes,team,person,directory,nearby,score,parse,blueprint,canEdit,link,uid} from './world'
import {tasks} from './components/map/tasks'
import {Meter} from './components/hud/TopHud'
const state=()=>useGame.getState()
export function show(dialog,player=''){state().set({dialog,player})}
function done(text){show('');state().notify(text)}
function travel(page){state().set({page,dialog:'',selected:'',jump:undefined})}
function act(label,fn,Icon=ArrowRight){return <button type="button" className="vaction" onClick={fn}><span>{label}</span><Icon/></button>}
function Tabs({values,value,on}){return <div className="vtabs">{values.map(v=><button type="button" aria-pressed={v===value} key={v} onClick={()=>on(v)}>{v}</button>)}</div>}
function Field({label,value,on,values}){return <label>{label}<Choice value={value} onChange={e=>on(e.target.value)}>{values.map(v=><option key={v}>{v}</option>)}</Choice></label>}
function Toggle({label,value,on}){return <label className="vcheck"><input type="checkbox" checked={!!value} onChange={e=>on(e.target.checked)}/>{label}</label>}
function pushTeam(t,extra={}){
 const g=state().game
 state().save({squad:t,...extra,log:[active(g).title+' · '+t.name+' · '+t.mode,...g.log].slice(0,50)})
}
function msg(name){
 const {game:g,save,set}=state(),s=g.social
 if(g.blocked.includes(name))return
 save({social:{...s,active:name,threads:s.threads.some(t=>t.id===name)?s.threads.map(t=>t.id===name?{...t,unread:0}:t):[...s.threads,{id:name,group:false,title:name,items:[],unread:0}]}})
 set({page:'Social',dialog:'',chatOpen:Date.now(),selected:''})
}
function changeMode(t,mode){return {...t,mode,limit:modes[mode],name:t.name==='My '+t.mode?'My '+mode:t.name}}
function Mode({t,set,min=1}){
 const patch=x=>set({...t,...x})
 return <><small>Play mode</small>{min===1?<ModeGrid value={t.mode} on={v=>set(changeMode(t,v))}/>:<Tabs values={Object.keys(modes).filter(k=>modes[k]>=min)} value={t.mode} on={v=>set(changeMode(t,v))}/>}
 {min===1&&t.mode!=='Custom'&&<button onClick={()=>set(changeMode(t,'Custom'))}>Custom · 5–20 players</button>}
 {t.mode==='Solo'?<p>Work at your own pace. You can invite friends later.</p>:<>
 <label>Group name<input maxLength={42} value={t.name} onChange={e=>patch({name:e.target.value})}/></label>
 {t.mode==='Custom'&&<Field label="Player limit" values={Array.from({length:21-Math.max(5,min)},(_,i)=>Math.max(5,min)+i)} value={t.limit} on={limit=>patch({limit:+limit})}/>}
 <Tabs values={['Shared roadmap','Independent']} value={t.shared?'Shared roadmap':'Independent'} on={v=>patch({shared:v==='Shared roadmap'})}/>
 <p>{t.shared?'Follow the same phases with individual progress.':'Keep your own maps. Compare progress and consistency.'} Up to {t.limit} players.</p>
 <details><summary>Group settings</summary><div className="vstack"><Field label="Joining" values={['Invite only','Approval','Public']} value={t.access} on={access=>patch({access})}/>
 <Toggle label="Lock group size" value={t.locked} on={locked=>patch({locked})}/>
 {t.mode==='Custom'&&<Field label="Ranking" values={['Default','Season XP','Consistency']} value={t.rule||'Default'} on={rule=>patch({rule})}/>}</div></details></>}
 </>
}
const dateNow=()=>{let d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
export function Create({first=false}={}){
 const {game:g,addJourney,set,page}=useGame()
 const [step,S]=useState(state().dialog==='import'?'import':'start'),[t,T]=useState(()=>team()),[goal,G]=useState(''),[outline,O]=useState(''),[ref,R]=useState(''),[error,E]=useState(''),[draft,D]=useState(null),[start,A]=useState(dateNow()),[privacy,P]=useState(first||!g.demo?'Private':g.privacy),[invite,I]=useState(false),[origin,B]=useState('start')
 function preview(m){B(step);D(m);G(m.title);E('');S('mode')}
 function read(fromPdf = false){
 try{const m=parse(outline,{fromPdf});if(ref){if(!link(ref)||new URL(ref).hostname!=='roadmap.sh')throw Error('Use a roadmap.sh reference URL.');m.reference=link(ref)}preview(m)}catch(e){E(e.message)}
 }
 function launch(){
 let m={...draft,title:goal.trim(),start,privacy}
 if(!m.title||!start)return
 const group=t.mode==='Solo'?team():{...t,name:t.name.trim()||'My '+t.mode}
 addJourney(m,group)
 set({selected:'',jump:undefined,page:(!first&&page==='Studio')||origin==='blank'||origin==='import'?'Studio':'Map',dialog:invite&&t.mode!=='Solo'?'invite':''})
 }
 const back=to=><button onClick={()=>S(to)}>Back</button>
 return <div className="vstack">{!first&&<small>New Questline · {step==='mode'?'02':step==='plan'?'03':'01'} / 03</small>}
 {step==='start'?<><h1>{first?'Your first Questline':'Choose a blueprint'}</h1>
 {act('Quick start from a goal',()=>S('goal'),Sparkles)}
 <p className="template-hint">Uses built-in templates</p>
 {act('30-day challenge',()=>{
   if(first) addJourney({...build('No roadmap'),vacant:true,nodes:[],edges:[],current:''},team())
   set({page:'Daily',dialog:'',selected:'',newChallenge:true})
 },ListChecks)}
 {act('Start from scratch',()=>S('blank'),PenTool)}
 {act('Import PDF',()=>show('pdf'),FileUp)}
 {act('Import blueprint',()=>S('import'),FileUp)}
 {act('Browse templates',()=>S('templates'),LayoutTemplate)}
 {!first&&<>{act('Fork & Remix',()=>S('fork'),GitFork)}
 {g.demo&&<button onClick={()=>show('join')}>Join with a code</button>}</>}</>:step==='goal'||step==='blank'?<>
 <h1>What's your goal?</h1><input autoFocus placeholder="Learn Rust" value={goal} maxLength={70} onChange={e=>G(e.target.value)}/>
 {step==='goal'&&<><p>Choose a template or enter your own goal.</p>{templates.map(([v])=><button className="outline-btn" key={v} onClick={()=>G(v)}>{v}</button>)}</>}
 <button className="black" disabled={!goal.trim()} onClick={()=>{let m=build(goal.trim());if(step==='blank'){m.nodes=[{...m.nodes[0],title:'First phase',steps:[],checked:[]}];m.edges=[];m.current=m.nodes[0].id}preview(m)}}>Continue</button>{back('start')}</>:step==='import'?<>
 <h1>Import blueprint</h1><p>Choose a PDF, Questline JSON, Markdown, plain outline or CSV with Phase,Quest,Resource headers.</p>
 <input type="file" accept=".pdf,.json,.csv,.txt,.md" onChange={async e=>{let f=e.target.files[0];if(f){if(/\.pdf$/i.test(f.name)||f.type==='application/pdf')return set({dialog:'pdf',pdfFile:f});if(f.size>500000)return E('File too large. Limit 500 KB.');try{const text=await f.text();if(/\.json$/i.test(f.name)&&!text.trimStart().startsWith('{'))return E('Choose a valid Questline JSON blueprint.');O(text);E('')}catch{E('This file could not be read. Try choosing it again.')}}}}/>
 <textarea rows={6} placeholder={'# Learn Python\n## Basics\n- Write a loop\n- Build a calculator\nBoss: Ship a small app'} value={outline} onChange={e=>O(e.target.value)}/>
 <label>roadmap.sh reference · Optional<input placeholder="https://roadmap.sh/backend" value={ref} onChange={e=>R(e.target.value.trim())}/></label><p>Links are saved as study resources. Paste your own outline above to create tasks.</p>
 {error&&<b role="alert">{error}</b>}<button className="black" onClick={()=>read()}>Preview blueprint</button>
 {/"imported"\s*:\s*true/.test(outline) && /"pdfName"\s*:/.test(outline) &&
   <button className="outline-btn" onClick={()=>read(true)}>Restore PDF blueprint</button>}{back('start')}</>:step==='fork'||step==='templates'?<>
 <h1>{step==='fork'?'Fork & Remix':'Templates'}</h1>
 {step==='templates'?<>{g.templates.map((b,i)=><button key={i} className="outline-btn" onClick={()=>preview(parse(JSON.stringify(b),{fromPdf:!!b.imported}))}>{b.title} · Saved</button>)}{templates.map(([v])=><button key={v} className="outline-btn" onClick={()=>preview(build(v))}>{v}</button>)}</>:<>{g.maps.filter(m=>!m.vacant&&!m.archivedAt).map(m=><button key={m.id} className="outline-btn" onClick={()=>preview({...parse(JSON.stringify(blueprint(m)),{fromPdf:!!m.imported}),title:m.title+' · Remix'})}>{m.title}</button>)}{g.demo&&g.social.posts.filter(p=>p.kind==='New roadmap').map(p=><button className="outline-btn" key={p.id} onClick={()=>preview(build(p.road))}>{p.road} · {p.author}</button>)}</>}{back('start')}</>:step==='mode'?<>
 <h1>{draft.title}</h1><details><summary>{draft.nodes.length} nodes · Preview</summary>{draft.nodes.map(n=><p key={n.id}>{n.kind} · {n.title}</p>)}</details>
 {!g.demo?<p>After creating your map, select a friend and choose “Invite to this quest” to share a copy.</p>:<Mode t={t} set={T}/>}{t.mode!=='Solo'&&<Toggle label="Invite friends after creation" value={invite} on={I}/>}
 <button className="black" onClick={()=>S('plan')}>Continue</button>{back(origin)}</>:<>
 <h1>Plan your journey</h1><label>Title<input value={goal} maxLength={90} onChange={e=>G(e.target.value)}/></label>
 <Field label="Category" values={categories} value={draft.category} on={category=>D({...draft,category})}/>
 <Field label="Current level" values={['Beginner','Intermediate','Advanced']} value={draft.level} on={level=>D({...draft,level})}/>
 <label>Weekly hours · {draft.hours}<input type="range" min="1" max="30" value={draft.hours} onChange={e=>D({...draft,hours:+e.target.value})}/></label>
 <Field label="Timeline in days" values={[...new Set([14,30,60,90,120,draft.days])]} value={draft.days} on={d=>D({...draft,days:+d,nodes:draft.nodes.map(n=>({...n,due:Math.round(n.due*d/draft.days),stepDue:n.stepDue&&Object.fromEntries(Object.entries(n.stepDue).map(([i,due])=>[i,Math.round(due*d/draft.days)]))}))})}/>
 <label>Start date<input type="date" value={start} onChange={e=>A(e.target.value)}/></label>{g.demo&&<Field label="Visibility" values={['Private','Friends','Public']} value={privacy} on={P}/>}
 <button className="black" disabled={!goal.trim()||!start} onClick={launch}>Create {t.mode} Questline</button>{back('mode')}</>}
 </div>
}
export function Side({children}){
 const {page,game:g}=useGame()
 return page==='Studio'?<aside className="box squad studioLobby"><Lobby/></aside>:<Comparison key={active(g).id}>{children}</Comparison>
}
export function Options(){return <button className="vmore" aria-label="Questline settings" title="Questline settings" onClick={()=>show('options')}><Ellipsis/></button>}

export function download(m){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(blueprint(m),null,2)],{type:'application/json'}));a.download=m.title.replace(/[^a-z0-9]+/gi,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function Copy({value,label}){const [status,S]=useState('')
 return <><button className="outline-btn" onClick={async()=>{try{await navigator.clipboard.writeText(value);S('Copied')}catch{S('manual')}}}>{status==='Copied'?status:label}</button>{status==='manual'&&<input readOnly onFocus={e=>e.target.select()} value={value}/>}</>}
export function Badge(){const {game:g}=useGame(),n=g.demo?inboxCount(g):0
 return <button className="vaction" onClick={()=>state().set({page:'Profile',profileTab:'Friends',selected:''})}><b>Friends {g.allowInvites&&n?'· '+n:''}</b><ArrowUpRight/></button>}
export function Hub(){
 const {game:g,save,set,notify,dialog:d,player:name}=useGame(),t=g.squad,m=active(g),solo=t.mode==='Solo',owner=t.owner==='You'
 const [q,Q]=useState(''),[config,C]=useState(()=>name==='Custom'?changeMode(t,'Custom'):t),[error,E]=useState(''),[tab,H]=useState(name==='Invites'?'Invites':name==='Find'?'Find':'Friends'),[next,N]=useState(''),[lookup,L]=useState(null)
 const friend=g.friends.includes(name),blocked=g.blocked.includes(name),f=t.members.find(x=>x.name===name)??person(name)
 const people=[...new Set([...g.friends,...g.requests,...g.sent,'Sam','Alex','Chloe',...rivals.map(x=>x.name)])]
 const patch=x=>save({squad:{...t,...x}})
 const prefs=x=>save({maps:g.maps.map(v=>v===m?{...m,...x}:v)})
 const url=location.href.split('#')[0],find=code=>g.archived?.[code]||directory.find(x=>x.code===code)||Object.values(g.teams).find(x=>x.code===code&&x.mode!=='Solo')
 const candidate=lookup||find(name)
 function invite(who){
 if(!who||g.blocked.includes(who)||t.pending.includes(who)||t.members.some(x=>x.name===who))return
 let a=solo?team('Duo'):t
 if(a.members.length+1+a.pending.length>=a.limit){
 if(a.locked||a.limit>=20)return E('Group is full. Change the size in group settings.')
 return show('expand',who)
 }
 pushTeam({...a,pending:[...a.pending,who]});show('invite')
 }
 function accept(who){
 if(t.members.length+1>=t.limit)return E('Group full. Change the size in group settings.')
 patch({members:[...t.members,person(who)],pending:t.pending.filter(v=>v!==who)})
 }
 function join(a){
 if(a.code===t.code)return E('Already in this group.')
 if(Object.values(g.teams).some(x=>x.code===a.code))return E('This group is active on another roadmap. Switch to it from Map.')
 if(a.members.some(p=>g.blocked.includes(p.name)))return E('Unblock the member first to join this group.');if(a.access==='Approval'&&!g.invites.includes(a.code)){save({applied:[...new Set([...g.applied,a.code])]});return done('Request pending · See Friends')}
 if(a.members.length>=a.limit)return E('Group is full.')
 const joined={...a,editors:a.shared?[]:a.editors,pending:[],members:a.members.map(p=>({...p,spot:0}))}
 const extra={invites:g.invites.filter(x=>x!==a.code),applied:g.applied.filter(x=>x!==a.code)}
 const prior=g.maps.findIndex(v=>v.id===a.source&&g.teams[v.id]?.mode==='Solo')
 if(prior>=0){
 const archived={...g.archived};delete archived[a.code]
 save({...extra,archived,active:prior,teams:{...g.teams,[a.source]:joined},...(prior===g.active?{squad:joined}:{})})
 }else if(a.shared||!solo){
 const source=g.maps.find(v=>v.id===a.source);const map=source?parse(JSON.stringify(blueprint(source)),{fromPdf:!!source.imported}):build(a.shared?'Full-Stack Backend Engineer':m.title)
 const copy=a.shared?map:parse(JSON.stringify(blueprint(m)),{fromPdf:!!m.imported})
 save({...extra,maps:[...g.maps,copy],active:g.maps.length,teams:{...g.teams,[copy.id]:joined}})
 }else pushTeam(joined,extra)
 travel('Map');notify('Joined '+a.name)
 }
 
 return <div className="vstack"><small>{m.title} · {t.mode}</small>{error&&<b role="alert">{error}</b>}
 {d==='lobby'?<Lobby modal/>:d==='lobbyMenu'?<>
 <h1>Play mode</h1>
 {owner&&act('Custom · 5–20 players',()=>show('mode','Custom'))}
 {act('Manage group',()=>show('group'))}
 {act('Friends & invitations',()=>show('friends'))}
 {!solo&&act('Leave group',()=>show('leave'))}
 </>:d==='capacity'?<>
 <h1>Keep everyone together</h1><p>There are more players or pending invitations than available slots. Remove a member or cancel an invitation before downsizing.</p>
 <button className="black" onClick={()=>show('group')}>Manage group</button>
 </>:d==='pick'||d==='byID'?<Picker byID={d==='byID'} people={people} invite={invite}/>:d==='options'?<>
 <h1>Questline settings</h1>
 {act('Manage roadmaps',()=>show('manage'))}
 {act(g.demo?'Play mode & members':'Invite friends',()=>show('group'),Users)}
 <small>Import &amp; export</small>
 {act('Import PDF',()=>show('pdf'),FileUp)}
 {act('Import blueprint',()=>show('import'),FileUp)}
 {act('Export blueprint · JSON',()=>download(m))}
 {act('Save as template',()=>{save({templates:[blueprint(m),...g.templates]});done('Template saved')})}
 {act('Duplicate roadmap',()=>{save({maps:[...g.maps,{...parse(JSON.stringify(blueprint(m)),{fromPdf:!!m.imported}),title:m.title+' · Copy'}],active:g.maps.length});travel('Studio')})}
 {act('Spectator preview',()=>show('watch',m.id))}
 {link(m.reference)&&<a href={link(m.reference)} target="_blank" rel="noopener noreferrer">Open roadmap.sh reference ↗</a>}
 {g.demo&&<Field label="Map visibility" values={['Private','Friends','Public']} value={m.privacy||g.privacy} on={privacy=>prefs({privacy})}/>}
 <Toggle label="Pause progress" value={m.paused} on={paused=>save(manage(g,m.id,paused?'pause':'resume'))}/>
 {g.demo&&<Toggle label="Hide other cats" value={g.hideCats} on={hideCats=>save({hideCats})}/>}
 {g.demo&&solo&&<Toggle label="Show nearby rivals on the map" value={g.rivalCats} on={rivalCats=>save({rivalCats})}/>}
 </>:d==='watch'?<Watch id={name}/>:d==='group'?<>
 <h1>{solo?'Race with friends':t.name}</h1>
 {!solo&&<><p>{t.mode} · {t.members.length+1}/{t.limit} · {t.shared?'Shared roadmap':'Independent journeys'} · Owner {t.owner}</p>
 {t.members.map(v=><button key={v.name} className="vaction" onClick={()=>show('player',v.name)}>{v.name}<code>{v.xp} XP ↗</code></button>)}</>}
 {owner&&act(solo?'Choose play mode':'Group settings',()=>show('mode'))}
 {owner&&!solo&&act('Invite & manage requests',()=>show('invite'))}
 {act('Friends & invitations',()=>show('friends'))}
 {act('Join with a code',()=>show('join'))}
 {act('Discover groups',()=>show('discover'))}
 {act('Map settings',()=>show('options'))}
 {!solo&&<><Toggle label="Mute group notifications" value={t.muted} on={muted=>patch({muted})}/><button className="outline-btn" onClick={()=>show('leave')}>Leave group</button></>}
 </>:d==='mode'?<>
 <h1>Play mode</h1><Mode t={config} set={C} min={solo?1:Math.max(2,t.members.length+1+t.pending.length)}/>
 <button className="black" onClick={()=>{pushTeam({...config,name:config.name.trim()||'My '+config.mode});show(config.mode==='Solo'?'group':'invite')}}>Save & continue</button>
 {!solo&&<button onClick={()=>show('leave')}>Return to Solo</button>}
 </>:d==='expand'?<>
 <h1>Make room for {name}?</h1><p>Increase your group capacity before inviting another player. They join only after accepting.</p>
 <button className="black" onClick={()=>{let a=changeMode(t,t.limit===2?'Trio':t.limit===3?'Quad':'Custom');pushTeam({...a,pending:[...a.pending,name]});show('invite')}}>Expand & invite</button>
 </>:d==='invite'?<>
 <h1>{t.name}</h1><p>Players are simulated. Messages and invites stay on this device.</p>
 <div className="row"><code>{t.code}</code><Copy label="Copy code" value={t.code}/></div>
 <Copy label="Copy local invite link" value={url+'#join='+t.code}/>
 {t.access!=='Invite only'&&<details><summary>Local join simulation</summary><div className="vstack"><p>{t.access==='Public'?'Open group':'Approve a join request'}</p>{rivals.filter(x=>!g.blocked.includes(x.name)&&!t.members.some(f=>f.name===x.name)).slice(0,2).map(x=><button className="outline-btn" key={x.name} onClick={()=>accept(x.name)}>{t.access==='Public'?'Simulate join':'Approve'} · {x.name}</button>)}</div></details>}<small>Pending · Simulate replies</small>
 {!t.pending.length&&<p>No pending invitations.</p>}
 {t.pending.map(v=><div className="row" key={v}><b>{v}</b><button onClick={()=>accept(v)}>Accept</button><button onClick={()=>patch({pending:t.pending.filter(x=>x!==v)})}>Decline</button></div>)}
 <small>Invite friends</small>
 {g.friends.filter(v=>!t.members.some(p=>p.name===v)&&!t.pending.includes(v)).map(v=><button className="vaction" key={v} onClick={()=>invite(v)}>{v}<Plus/></button>)}
 {act('Find players',()=>show('friends','Find'))}
 <button className="black" onClick={()=>show('group')}>Manage group</button></>:d==='leave'?<>
 <h1>Leave {t.name}?</h1><p>Your personal map, XP, proof and streak stay with you. Group chat and standings will close.</p>
 {owner&&t.members.length>1&&<Field label="Transfer ownership or disband" values={['Choose…',...t.members.map(v=>v.name),'Disband group']} value={next} on={N}/>}
 <button className="black" disabled={owner&&t.members.length>1&&(!next||next==='Choose…')} onClick={()=>{
 const record=next&&next!=='Disband group'?'Owner transferred to '+next:owner?'Group closed':'Left group'
 const archived={...g.archived};if(t.members.length>1&&next!=='Disband group')archived[t.code]={...t,owner:next||t.owner,mapTitle:m.title,source:m.id}
 save({squad:team(),archived,log:[t.name+' · '+record,...g.log]});done('Solo mode · Progress kept')
 }}>Leave & return to Solo</button><button onClick={()=>show('group')}>Cancel</button>
 </>:d==='join'?<>
 <h1>Join a group</h1>
 {!candidate?<><input placeholder="Invite code or local link" value={q} onChange={e=>Q(e.target.value)}/><p>Try QL-API or QL-RUN in this local demo.</p><button className="black" onClick={()=>{const a=find(q.split('#join=').pop().trim().toUpperCase());if(a){L(a);E('')}else E('No matching group in this demo.')}}>Preview group</button>{act('Discover groups',()=>show('discover'))}</>:<>
 <h2>{candidate.name}</h2><p>{candidate.mode} · {candidate.members.length}/{candidate.limit} players · {candidate.access}</p><p>{candidate.members.map(x=>x.name).join(' · ')}</p>
 <p>{candidate.shared?'Shared · '+(candidate.mapTitle||'Full-Stack Backend Engineer'):'Independent journeys · Progress and consistency'} · Day {g.day}/90</p>
 <p>{candidate.shared||!solo?'Creates a new map. Your existing progress stays on the original.':'Keep this roadmap and its progress.'}</p>
 {Object.values(g.teams).some(x=>x.code===candidate.code)?<button className="black" onClick={()=>{save({active:g.maps.findIndex(v=>g.teams[v.id]?.code===candidate.code)});travel('Map')}}>Open existing group</button>:<button className="black" onClick={()=>join(candidate)}>{candidate.access==='Approval'&&!g.invites.includes(candidate.code)?'Request to join':'Join group'}</button>}
 </>}</>:d==='discover'?<Discover/>:d==='friends'?<>
 <h1>Friends</h1><Tabs values={['Friends','Find','Invites','Blocked']} value={tab} on={v=>{H(v);Q('')}}/>
 {tab==='Invites'?<>
 <p>Players are simulated. Messages and invites stay on this device.</p>
 {g.requests.map(v=><div className="row" key={v}><button onClick={()=>show('player',v)}><b>{v}</b></button><button onClick={()=>save({friends:[...new Set([...g.friends,v])],requests:g.requests.filter(x=>x!==v)})}>Accept</button><button onClick={()=>save({requests:g.requests.filter(x=>x!==v)})}>Decline</button></div>)}
 {g.invites.map(code=><div key={code} className="row"><button onClick={()=>show('join',code)}>{find(code)?.name} ↗</button><button onClick={()=>save({invites:g.invites.filter(v=>v!==code)})}>Decline</button></div>)}
 {g.sent.map(v=><button className="outline-btn" key={v} onClick={()=>save({friends:[...g.friends,v],sent:g.sent.filter(x=>x!==v)})}>Simulate {v} accepting</button>)}
 {g.applied.map(v=><button className="outline-btn" key={v} onClick={()=>save({invites:[...new Set([...g.invites,v])],applied:g.applied.filter(x=>x!==v)})}>Simulate approval · {find(v)?.name}</button>)}
 {!g.requests.length&&!g.invites.length&&!g.sent.length&&!g.applied.length&&<p>All caught up.</p>}
 </>:<><input value={q} onChange={e=>Q(e.target.value)} placeholder="Search name or player ID"/>
 {(tab==='Blocked'?g.blocked:tab==='Friends'?g.friends:people.filter(n=>!g.blocked.includes(n))).filter(v=>matchesPlayer(v,q)).slice(0,30).map(v=><button key={v} className="vaction" onClick={()=>show('player',v)}>{v}<code>@{v.toLowerCase()} · {playerId(v)} ↗</code></button>)}</>}
 </>:d==='player'?<ProfileCard name={name} friend={friend} blocked={blocked} invite={invite} challenge={()=>{if(solo)return invite(name);const copy=parse(JSON.stringify(blueprint(m)),{fromPdf:!!m.imported}),a=team('Duo','Duo · '+name,{pending:[name]});copy.title+=' · Duo';save({maps:[...g.maps,copy],active:g.maps.length,teams:{...g.teams,[copy.id]:a}});set({selected:'',jump:undefined});show('invite')}}>
 {friend&&act('Remove friend',()=>save({friends:g.friends.filter(x=>x!==name)}))}
 {t.members.some(x=>x.name===name)?owner&&<>
 {act(t.editors.includes(name)?'Revoke edit access':'Allow roadmap edits',()=>patch({editors:t.editors.includes(name)?t.editors.filter(x=>x!==name):[...t.editors,name]}))}
 {act('Transfer ownership',()=>show('transfer',name))}
 {act('Remove from group',()=>show('remove',name))}</>:null}
<details><summary>Public roadmap & achievements</summary><div className="vstack">{templates.find(v=>v[0]===g.social.posts.find(p=>p.author===name)?.road)?.slice(0,6).map(v=><p key={v}>{v}</p>)}{g.social.posts.filter(p=>p.author===name).map(p=><p key={p.id}>{p.title||p.text}</p>)}<p>{rank(f.xp)} · Season {g.seasonNumber}</p></div></details>
 {act('Block player',()=>show('block',name))}
 {act('Report player',()=>show('report',name))}
 </ProfileCard>
 :['block','report','remove','transfer'].includes(d)?<>
 <h1>{d[0].toUpperCase()+d.slice(1)} {name}?</h1>
 {d==='report'&&<><p>Reports stay on this device in the demo.</p><textarea placeholder="What happened?" value={q} onChange={e=>Q(e.target.value)}/></>}
 {d==='transfer'&&<p>You will become a member and lose owner controls.</p>}
 <button className="black" onClick={()=>{
 const without=list=>list.filter(x=>x!==name)
 if(d==='report')save({reports:[...g.reports,{name,text:q}]})
 if(d==='block')save({profile:{...g.profile,approved:without(g.profile.approved),messageRequests:g.profile.messageRequests.filter(m=>m.author!==name)},blocked:[...g.blocked,name],friends:without(g.friends),sent:without(g.sent),requests:without(g.requests),squad:{...t,pending:without(t.pending)}})
 if(d==='remove')patch({members:t.members.filter(x=>x.name!==name),editors:without(t.editors)})
 if(d==='transfer')patch({owner:name})
 done('Saved locally')
 }}>Confirm</button><button onClick={()=>show('player',name)}>Cancel</button>
 </>:<>
 <h1>Privacy & activity</h1><Field label="Default visibility" values={['Private','Friends','Public']} value={g.privacy} on={privacy=>save({privacy})}/>
 <Toggle label="Show pending invitations" value={g.allowInvites} on={allowInvites=>save({allowInvites})}/>
 <Toggle label="Hide other cats" value={g.hideCats} on={hideCats=>save({hideCats})}/>
 <Badge/><details><summary>Group history</summary>{g.log.map((l,i)=><p key={i}>{l}</p>)}</details></>}
 </div>
}
function Watch({id}){
 const g=useGame(s=>s.game),m=g.maps.find(x=>x.id===id)
 return m?<><h1>{m.title}</h1><small>Read-only · Local spectator view</small>{m.nodes.filter(n=>n.kind!=='Quest').map(n=>{const rows=n.kind==='Phase'?tasks(m,n):[n];return <details key={n.id}><summary>{n.title} · {rows.filter(r=>r.done).length}/{rows.length}</summary>{rows.map(r=><p key={r.id}>{r.done?'✓':'○'} {r.title}</p>)}</details>})}{g.demo&&<Copy label="Copy local spectator link" value={location.href.split('#')[0]+'#watch='+m.id}/>} </>:<p>This map is unavailable on this device.</p>
}
function Discover(){
 const [q,Q]=useState(''),[filters,F]=useState({})
 const list=directory.filter(a=>(a.name+' '+a.topic+' '+a.category+' '+a.region).toLowerCase().includes(q.toLowerCase())&&Object.entries(filters).every(([k,v])=>v==='All'||String(a[k])===v))
 return <div className="vstack"><h2>Discover</h2><input type="search" placeholder="Search groups, goals or university" value={q} onChange={e=>Q(e.target.value)}/>
 <details><summary>Filters</summary><div className="vfields">{['mode','category','level','hours','language','region'].map(k=><Field key={k} label={k==='hours'?'Hours/week':k} values={['All',...new Set(directory.map(a=>a[k]))]} value={filters[k]||'All'} on={v=>F({...filters,[k]:v})}/>)}</div></details>
 {list.map(a=><button className="vaction" key={a.code} onClick={()=>show('join',a.code)}><span><b>{a.name}</b><p>{a.topic} · {a.mode} · {a.hours}h/week</p></span><ArrowUpRight/></button>)}
 {!list.length&&<p>No matches. Try clearing the filters.</p>}{act('Join with code',()=>show('join'))}</div>
}
export {ArenaRace as Arena,travel,msg,pushTeam,Tabs,Discover}
export function Notice(){
 const {game:g}=useGame(),home=useHomeRace(),n=g.demo?inboxCount(g):home?.requests??0
 const label=g.demo?'Friends and invitations':home?.ready?'Friends and invitations · @'+g.profile.username:'Sign in or invite friends'
 return <button className="vnotice" title={label} aria-label={label} onClick={()=>state().set({page:'Profile',profileTab:g.demo&&n?'Inbox':'Friends',selected:''})}><Users/>{n>0&&(!g.demo||g.allowInvites)&&<b>{n}</b>}</button>
}
