import {matchesPlayer, playerId, presence} from './store/profile'
import {RankMeter} from './components/profile/SeasonProgress'
import {useState} from 'react'
import {motion} from 'motion/react'
import {Gamepad2,Check,Plus,Crown,Ellipsis,Copy,ArrowRight,ArrowUpRight,Flag,UserPlus,Users,ScrollText,X,MessageCircle,ChevronDown} from 'lucide-react'
import {active,useGame,rank} from './store/useGameStore'
import {athlete,race,fmt,fixed,selectMode,requestReply} from './race'
import {modes} from './world'
import {CatAvatar} from './components/cat/CatAvatar'
import {show,travel,pushTeam,Discover,Tabs,msg} from './V5'
import {categories} from './data/mockData'

export function openPlayer(name){
 if(name==='You')travel('Profile')
 else show('player',name)
}
function Portrait({p,size=36}){
 return <CatAvatar mine={p.me} variant={p.variant} days={p.idleDays} size={size}/>
}
export function ModeGrid({value,on}){
 return <div className="modeGrid">{fixed.map((v,i)=>
  <button key={v} type="button" aria-pressed={v===value} onClick={()=>on(v)}>
    <span aria-hidden="true">{Array.from({length:i+1},(_,j)=><CatAvatar key={j} size={i===3?28:32}/>)}</span>
    <b>{v}</b>{v===value&&<Check className="modeMark"/>}
  </button>
 )}</div>
}
function ShareCode({code}){
 const [copied,C]=useState(false),[manual,M]=useState(false)
 return <><button className="codeRow" onClick={async()=>{
   try{await navigator.clipboard.writeText(code);C(true);setTimeout(()=>C(false),1800)}catch{M(true)}
 }} aria-label="Copy invitation code"><span>{copied?'Copied':'Code'}　{code}</span>{copied?<Check/>:<Copy/>}</button>
 {manual&&<input readOnly value={code} autoFocus onFocus={e=>e.target.select()}/>}</>
}
export function Lobby({modal=false}){
 const {game:g,notify}=useGame(),t=g.squad,solo=t.mode==='Solo',host=t.owner==='You'
 const people=['You',...t.members.map(x=>x.name)],free=t.limit-people.length
 function choose(mode){
  if(mode===t.mode)return
  const result=selectMode(t,mode)
  if(result.dialog)return show(result.dialog)
  pushTeam(result.squad)
  notify(mode+' mode')
 }
 return <div className={'lobby'+(modal?' inDialog':'')}>
 <div className="row"><h2><Gamepad2/>Play mode</h2><button aria-label="More play modes and settings" title="Custom mode & group settings" onClick={()=>show('lobbyMenu')}><Ellipsis/></button></div>
 <ModeGrid value={t.mode} on={choose}/>
 <div className="row rosterTitle"><h2>{solo?'Solo':('Your '+t.mode)}</h2><code>{people.length} / {t.limit}</code></div>
 <div className="roster">{people.map(name=>{
 const p=athlete(g,name)
 return <button key={name} onClick={()=>openPlayer(name)}><Portrait p={p} size={34}/><span><b>{name}{name===t.owner&&<Crown/>}</b><code>Lv. {p.level}</code></span></button>
 })}
 {t.pending.map(name=><button key={name} onClick={()=>show('invite')}><Portrait p={athlete(g,name)} size={30}/><b>{name}</b><small>Pending</small></button>)}
 </div>
 {solo?<p>Just you and your roadmap. Select a team size to invite friends.</p>:host?<>{free>t.pending.length&&<>
 {Array.from({length:Math.min(3,free-t.pending.length)},(_,i)=><button key={i} onClick={()=>show('pick')} className="emptySlot"><Plus/>Invite player</button>)}
 <button className="black" onClick={()=>show('byID')}><UserPlus/>Invite by ID</button></>}
 {t.pending.length>0&&<button className="outline-btn" onClick={()=>show('invite')}>Review invitations</button>}
 {free>0&&<ShareCode key={t.code} code={t.code}/>}
 {!free&&<button className="outline-btn" onClick={()=>show('group')}>Manage group</button>}</>:<button className="outline-btn" onClick={()=>show('leave')}>Leave group</button>}
 <button className="joinCode" onClick={()=>show('join')}>Join with code <ArrowRight/></button>
 </div>
}
export function Picker({byID,people,invite}){
 const {game:g}=useGame(),t=g.squad,[q,Q]=useState(''),query=q.trim().toLowerCase().replace(/^@/,'')
 const available=(query?people:g.friends).filter(n=>!g.blocked.includes(n)&&!t.members.some(x=>x.name===n)&&!t.pending.includes(n)&&matchesPlayer(n,query)).sort((a,b)=>Number(b.toLowerCase()===query)-Number(a.toLowerCase()===query)).slice(0,12)
 return <><h1>{byID?'Invite by ID':'Invite player'}</h1>
 <input autoFocus placeholder={byID?'Enter player ID, e.g. PL00000001':'Find a friend or enter @ID'} aria-label="Find player by ID" value={q} onChange={e=>Q(e.target.value)}/>
 {!query&&<small>Friends</small>}
 {available.map(name=><div key={name} className="row"><button onClick={()=>openPlayer(name)}><Portrait p={athlete(g,name)}/>{name} · @{name.toLowerCase()}</button><button className="black" onClick={()=>invite(name)}>Invite</button></div>)}
 {!available.length&&<p>{query?'No available players found. Try another ID.':'Try a player ID or share your code.'}</p>}
 <ShareCode code={t.code}/><p>Invitations are simulated on this device.</p></>
}
export function ProfileCard({name,friend,blocked,invite,challenge,children}){
 const {game:g,save}=useGame(),p=athlete(g,name),t=g.squad,pending=g.sent.includes(name),requested=g.requests.includes(name),member=t.members.some(x=>x.name===name)
 return <>
 <div className="playerIntro"><Portrait p={p} size={72}/><div><h1>{name}</h1><code>@{name.toLowerCase()} · {playerId(name)} · {presence(g,name)}</code><p>Level {p.level} · {rank(p.xp,p.me?g:undefined)}</p></div></div>
 {blocked?<button className="outline-btn" onClick={()=>save({blocked:g.blocked.filter(x=>x!==name)})}>Unblock</button>:<>
 <div className="playerStats">{[['Season XP',fmt(p.xp)],['Streak',p.streak+' days'],['Bosses cleared',p.bosses],['Friends rank',friend?'#'+race(g,'Friends').rows.find(x=>x.name===name)?.place:'—']].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
 {!friend&&<button className="black" onClick={()=>save(requested?requestReply(g,name,true):{sent:pending?g.sent.filter(x=>x!==name):[...g.sent,name]})}><UserPlus/>{requested?'Accept request':pending?'Cancel request':'Add friend'}</button>}
 <div className="playerActions"><button className={friend?'black':'outline-btn'} onClick={()=>msg(name)}>Message</button>
 {!member&&t.owner==='You'&&t.mode!=='Solo'&&<button className="outline-btn" disabled={t.pending.includes(name)} onClick={()=>invite(name)}>{t.pending.includes(name)?'Invited':'Invite'}</button>}
  {member&&<button className="outline-btn" onClick={()=>{
  const state=useGame.getState()
  state.set({wiggle:name,dialog:''})
  state.notify('Nudged '+name)
  setTimeout(()=>{if(useGame.getState().wiggle===name)state.set({wiggle:''})},700)
 }}>Nudge</button>}
 <button className="outline-btn" onClick={challenge}>Challenge</button></div>
 <details><summary>More options</summary><div className="vstack">{children}</div></details></>}
 </>
}
export function Requests(){
 const {game:g,save}=useGame()
 return <section className="box stack friendCard"><div className="row"><h2>Friend requests</h2><code>{g.requests.length}</code></div>
 {g.requests.length?g.requests.map(n=><div key={n} className="requestRow">
 <button onClick={()=>openPlayer(n)}><Portrait p={athlete(g,n)}/><b>{n}</b></button>
 <button className="black" aria-label={'Accept '+n} onClick={()=>save(requestReply(g,n,true))}>Accept</button>
 <button className="dismiss" aria-label={'Decline '+n} onClick={()=>save(requestReply(g,n,false))}><X/></button></div>):<p>No pending friend requests.</p>}
 <button className="outline-btn" onClick={()=>show('friends','Find')}><Plus/>Add friend</button>
 {g.invites.length>0&&<button className="row" onClick={()=>show('friends','Invites')}>Group invitations · {g.invites.length}<ArrowUpRight/></button>}</section>
}
function Tracks({filter,category,mini=false}){
 const {game:g}=useGame(),{rows,mine,max,unit,gap}=race(g,filter,category)
 const start=mini?Math.max(0,Math.min(mine-1,rows.length-4)):0
 const visible=mini?rows.slice(start,start+4):rows.slice(0,100)
 if(!mini&&mine>=100)visible.push(rows[mine])
 const summary=rows.length===1?'You’re racing solo':"You’re #"+(mine+1)+' of '+rows.length+(mine?'　·　'+(gap?fmt(gap)+unit+' behind ':'Tied with ')+rows[mine-1].name:'　·　Leading')
 return <div className={mini?'tracks mini':'tracks'}>
 {!mini&&<><div className="row"><h2><Flag/>{filter==='Friends'?'Friends’ race':filter}</h2><span>{unit==='%'?'Group score':'Season XP'}</span></div>
 <span className="gapInfo">{summary}</span></>}
 {visible.map(p=><motion.button layout="position" key={p.name} className={'lane'+(p.me?' isMe':'')} onClick={()=>openPlayer(p.name)} title={'View '+p.name+' · '+fmt(p.value)+unit}>
 <span className="laneRank">#{p.place}</span>
 <span className="laneText"><b>{p.name}</b><span>Lv. {p.level}</span><code>{fmt(p.value)}{unit}</code></span>
 <span className="rail"><span className="meter"><i style={{width:p.pct+'%'}}/></span>
 <span className="runner" style={{left:p.pct+'%'}}><Portrait p={p} size={mini?24:48}/></span></span>
 </motion.button>)}
 {rows.length===1&&<button className="outline-btn" onClick={()=>filter==='Friends'?show('friends','Find'):show('group')}><Plus/>{filter==='Friends'?'Add friend':'Race with friends'}</button>}
 {!mini&&<div className="scale"><code>0{unit}</code><i/><code>{fmt(max)}{unit}</code><Flag/></div>}
 </div>
}
export function Comparison({children}){
 const {game:g,set}=useGame(),[tab,T]=useState('Friends')
 const filter=tab==='Group'?'My Group':tab==='Rivals'?'Nearby Rivals':'Friends'
 return <aside className="box squad comparison">
 <div className="row"><button onClick={()=>show('group')}><h2><Users/>{g.squad.mode}<ChevronDown/></h2></button>
 <button aria-label="Open full race" onClick={()=>set({page:'Arena',arenaTab:filter,selected:''})}><ArrowUpRight/></button></div>
 <Tabs values={['Friends','Group','Rivals']} value={tab} on={T}/>
 <Tracks filter={filter} mini/>
 {g.squad.mode!=='Solo'&&<button className="outline-btn" onClick={()=>show('group')}>Manage {g.squad.mode}</button>}
 <div className="divider"/><div className="row"><h2><ScrollText/>Proof feed</h2><button aria-label="All proofs" onClick={()=>travel('Social')}><ArrowUpRight/></button></div>{children}</aside>
}
export function ArenaRace(){
 const {game:g,save,arenaTab,set}=useGame(),m=active(g),[tab,T]=useState(arenaTab||'Friends'),[cat,C]=useState(m.category)
 return <section className="view arenaRace"><small>Season {g.seasonNumber} · Day {g.day} / 90</small><h1>90-Day Arena</h1>
 <div className="tabs vwrap">{['Nearby Rivals','Friends','My Group','Global Top 100','Categories','Discover'].map(v=><button key={v} aria-pressed={v===tab} onClick={()=>{set({arenaTab:v});T(v)}}>{v}</button>)}</div>
 {tab==='Categories'&&<Tabs values={categories} value={cat} on={C}/>}
 <div className="columns"><div className="box raceCard">{tab==='Discover'?<Discover/>:<>
 <Tracks filter={tab} category={cat}/>
 {tab==='My Group'&&<button className="outline-btn" onClick={()=>show('group')}>Manage group</button>}
 </>}</div>
 <div className="stack"><div className="box stack ladder"><h2>Rank ladder</h2>
 <RankMeter xp={g.xp}/>
 <button className="outline-btn" onClick={()=>useGame.getState().showRecap()}>Season recap and ranks</button>
 </div><Requests/><details className="box raceExtra"><summary>Season settings</summary>
 <button className="outline-btn" aria-pressed={g.sprint} onClick={()=>save({sprint:!g.sprint})}>7-Day Placement Sprint · {g.sprint?'On':'Off'}</button><p>Daily rewards stop at 500 XP, including bonuses.</p></details></div>
 </div></section>
}
