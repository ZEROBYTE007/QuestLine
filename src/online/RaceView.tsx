import { directRoom } from '../backend/social'
import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight, Flag, Plus, RefreshCw, Users, X } from 'lucide-react'
import { useGame, active } from '../store/useGameStore'
import { level, rankInfo, formatXP } from '../store/season'
import { ActivityGrid } from '../components/profile/ActivityGrid'
import { Radar } from '../components/profile/ProfileView'
import { Crest } from '../components/profile/SeasonProgress'
import { CatAvatar } from '../components/cat/CatAvatar'
import { useHomeRace } from './Home'
import { homeSnapshot, shape, topics, type Friend, type RaceSummary } from './race'

const percent=(a:number,b:number)=>b?Math.round(100*a/b):0
const access=()=>useGame.getState().set({dialog:'friends'})
function Bar({value}:{value:number}) {
  return <span className="race-progress"><i style={{width:Math.min(value,100)+'%'}}/></span>
}
function Refresh() {
  const home=useHomeRace()
  if(!home?.api)return null
  return <button className="race-icon" aria-label="Refresh friends" title="Refresh friends" onClick={home.retry}>
    <RefreshCw size={16}/></button>
}
function Status() {
  const h=useHomeRace()
  if(!h)return null
  return h.error||h.syncError ? <p role="alert">{h.error||h.syncError} <button onClick={h.retry}>Retry</button></p> :
    h.api && h.board ? <small className="race-time">{h.sending?'Updating…':'Updated '+new Date(h.at!).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</small> : null
}

export function ShareSettings({mini=false}:{mini?:boolean}){
  const home=useHomeRace()
  const [review,setReview]=useState(false)
  if(!home?.account)return null
  return <div className="race-consent">
    {!mini && <b>Home progress</b>}
    {!review && <button disabled={home.working} onClick={()=>setReview(true)}>
      {home.sharing?'Sharing with friends':home.board?.sharing?'Sharing from another device':'Share my progress'} <ChevronRight size={15}/>
    </button>}
    {review && <>
      <p>Accepted friends see your cat, activity, rank, skills, current goal, phase and Daily totals. Only people you play with see completed topics on shared maps. Notes and proofs stay private.</p>
      {!home.sharing && home.board?.sharing && <p>This replaces the progress shared by your other device.</p>}
      <div className="race-actions">
        {!home.sharing && <button className="black" disabled={home.working} onClick={async()=>{if(await home.toggle(true))setReview(false)}}>Share this profile</button>}
        {(home.sharing||home.board?.sharing)&&<button disabled={home.working} onClick={async()=>{if(await home.toggle(false))setReview(false)}}>Stop sharing</button>}
        <button onClick={()=>setReview(false)}>Close</button>
      </div>
    </>}
    {!mini && !home.error && <Status/>}
  </div>
}

function Invite({person}:{person:Friend}){
  const h=useHomeRace()
  const m=useGame(s=>active(s.game))
  const [confirm,ask]=useState(false)
  if(!h?.api || m.vacant || m.archivedAt || !m.nodes.length)return null
  const link=m.party?.code===h.code&&m.party.shape===shape(m)?m.party:null
  const grant=h.board?.maps.find(a=>a.code===person.code&&a.id===link?.id)
  if(grant)return <p className="race-note">{grant.joined?'Playing together':grant.outgoing?'Invitation sent':'You’re invited'} · {grant.title}</p>
  if(link && h.board?.maps.some(a=>!a.outgoing&&a.id===link.id))return <p>Only the host can invite more players to this quest.</p>
  return !confirm?<button className="outline-btn" onClick={()=>ask(true)}><Plus size={16}/> Invite to this quest</button> :
    <div className="race-confirm">
      <strong>Invite @{person.handle} to {m.title}?</strong>
      {!h.sharing && <p>This turns on progress sharing for this profile. Accepted friends can see your current goal, phase, cat, activity, skills, rank and Daily totals.</p>}
      <p>Share a copy of the current phases and quests. You’ll see each other’s progress. Future Studio edits stay local.</p>
      <div className="race-actions">
        <button className="black" disabled={h.working} onClick={async()=>{if(await h.invite(person))ask(false)}}>{h.sharing?'Send quest invitation':'Share progress and invite'}</button>
        <button onClick={()=>ask(false)}>Cancel</button>
      </div>
    </div>
}

function VisitBody({person}:{person:Friend}) {
  const h=useHomeRace()!
  const g=useGame(s=>s.game)
  const card=h.board?.cards[person.code]
  const s=card?.summary
  const today=s&&s.today===g.lastDay
  const todayCount=today?s.activity[s.today]?.tasks??0:0
  return <>
    <div className="race-identity">
      {s && <CatAvatar preview={s.cat} size={76} interactive/>}
      <div><h2>{person.name}</h2><p>@{person.handle}</p>
      {s && <b>Lv. {level(s.life)} · {formatXP(s.life)} lifetime XP</b>}</div>
    </div>
    <Invite person={person}/>
    {!s||!card ? <p>This friend hasn’t shared home progress. They can enable it on Map or in Arena.</p> : <>
      <div className="race-summary">
        <Crest xp={s.xp} size={62}/>
        <div><small>Season {s.season} · Day {s.day}</small><h3>{rankInfo(s.xp).name} · {formatXP(s.xp)} XP</h3></div>
        <div><small>Today · {todayCount} {todayCount===1?'quest':'quests'}</small>
          <h3>{today?s.daily:0} / {s.goal} XP</h3><Bar value={percent(today?s.daily:0,s.goal)}/></div>
      </div>
      <p className="race-note">Last shared {new Date(card.updated).toLocaleString()} · {s.streak} day streak</p>
      {s.focus && <div className="race-objective"><b>{s.focus.title}</b>
        <p>{s.focus.stage} · {s.focus.done} of {s.focus.total} tasks · {percent(s.focus.done,s.focus.total)}%</p>
        <Bar value={percent(s.focus.done,s.focus.total)}/></div>}
      {s.dailyList.map((d,i)=><div key={i} className="race-objective">
        <b>{d.name} · 30 days</b>
        <p>{today&&d.due?'Today '+d.count+' / '+d.due+' · ':''}{d.done} / {d.total} overall · {percent(d.done,d.total)}%</p>
        <Bar value={percent(d.done,d.total)}/>
      </div>)}
      {g.maps.filter(m=>m.party?.code===h.code && !m.archivedAt).map(m=>{
        const track=card.tracks[m.party!.id]
        if (!track || track.shape!==shape(m))return null
        let step=0
        return <div className="race-topics" key={m.id}>
          <h3>Shared quest · {m.title}</h3><p>Currently at {track.stage} · {track.done} / {track.total} tasks</p>
          {topics(m).map((group,i)=>{
            const start=step
            step+=group.rows.length
            const bits=track.bits.slice(start,step)
            return <details key={i} open={i===track.spot}>
              <summary>{group.name} · {bits.split('1').length-1}/{bits.length}</summary>
              {group.rows.map((r,j)=><div key={r.id} className="race-topic">
                {bits[j]==='1'?<Check aria-label="Completed" size={17}/>:<i aria-label="Open"/>}
                <span>{r.title}</span><small>{r.done?'You ✓':'You · Open'}</small>
              </div>)}
            </details>
          })}
        </div>
      })}
      <ActivityGrid days={s.activity} today={g.lastDay} visitor/>
      <div className="race-stats">
        <div><h3>Skill radar</h3><Radar data={{stats:s.skills,streak:s.streak}}/></div>
        <div><h3>Season history</h3>
          <p>Season {s.season} · {rankInfo(s.xp).name}</p>
          {s.history.map((a,i)=><p key={i}>Season {a.number} · {rankInfo(a.xp).name} · {formatXP(a.xp)} XP · Peak {rankInfo(a.peak).name}</p>)}
          {!s.history.length&&<p>No completed seasons yet.</p>}
        </div>
      </div>
    </>}
  </>
}

export function FriendVisit(){
  const home=useHomeRace()
  const person=home?.friends.find(p=>p.code===home.friend)
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(person)ref.current?.showModal()},[person?.code])
  if(!person||!home)return null
  const close=()=>home.visit('')
  return <dialog ref={ref} className="race-visit" aria-label="Friend profile" onCancel={close}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <article key={person.code}>
      <div className="race-head"><b>Friend profile</b><Refresh/><button className="race-icon" aria-label="Close profile" onClick={close}><X size={17}/></button></div>
      <button className="outline-btn" onClick={()=>{
        close()
        home.viewSocial(v=>({...v,room:directRoom(home.code,person.code),messages:50}))
        useGame.getState().set({page:'Social',chatOpen:Date.now(),dialog:'',selected:''})
      }}>Message @{person.handle}</button>
      <VisitBody person={person}/>
      {home.error&&<p role="alert">{home.error}</p>}
    </article>
  </dialog>
}

type Metric='Season XP'|'Today'|'Goal'
function RaceList({mini=false,metric='Season XP',group=false}:{mini?:boolean;metric?:Metric;group?:boolean}){
  const h=useHomeRace()
  const g=useGame(s=>s.game)
  const own=h?.summary??homeSnapshot(g,'').summary
  const m=active(g)
  const id=m.party?.code===h?.code ? m.party?.id:undefined
  function objective(s?:RaceSummary) {
    const first=s?.dailyList[0]
    return s?.focus??(first?{title:first.name,stage:'30-day challenge',done:first.done,total:first.total,spot:0}:null)
  }
  const rows=[{person:undefined as Friend|undefined,summary:own as RaceSummary|undefined,focus:objective(own)},
    ...(h?.friends??[]).flatMap(person=>{
      const card=h?.board?.cards[person.code]
      const track=id?card?.tracks[id]:undefined
      const joined=id && h?.board?.maps.some(v=>v.id===id&&v.joined&&v.code===person.code)
      if(group&&!track&&!joined)return []
      return [{person,summary:card?.summary,focus:group?track:objective(card?.summary)}]
    })].map(r=>{
      const s=r.summary
      const daily=s?.today===g.lastDay?s.daily:0
      const value=!s?-1:metric==='Today'?daily:metric==='Goal'?r.focus?.total?percent(r.focus.done,r.focus.total):-1:s.xp
      return {...r,value,daily}
    }).sort((a,b)=>b.value-a.value)
  const max=metric==='Goal'?100:metric==='Today'?500:Math.max(1200,Math.ceil(rows[0].value/200)*200)
  return <div className="race-list" data-mini={mini}>
    {rows.map(({person,summary:s,value,daily,focus})=>{
      const name=person?.name??'You'
      const rank=rows.findIndex(x=>x.value===value)+1
      return <button type="button" key={person?.code??'self'} data-mine={!person}
        className="race-lane" aria-label={person?'View @'+person.handle:'View my profile'}
        onClick={()=>person?h?.visit(person.code):useGame.getState().set({page:'Profile',profileTab:'Overview',selected:''})}>
        <span className="race-head">
          <small>{value<0?'—':'#'+rank}</small>
          <strong>{name}</strong>
          {s && <small>Lv. {level(s.life)}</small>}
          {value>=0&&<code>{formatXP(value)}{metric==='Goal'?'%':' XP'}</code>}
        </span>
        {s ? <>
          <span className="race-caption">{rankInfo(s.xp).name} · {focus?.title??'No active quest'}</span>
          {value>=0 && <span className="race-track"><i style={{width:value/max*100+'%'}}/>
            <span style={{left:value/max*100+'%'}}><CatAvatar preview={s.cat} size={mini?32:48}/></span>
          </span>}
          <span className="race-caption">{mini?'':'Today '}{daily}/{s.goal} XP · {focus?percent(focus.done,focus.total)+'%'+(mini?'':' · '+focus.stage):'No roadmap'}</span>
        </>:<span className="race-caption">@{person?.handle} · Progress private</span>}
      </button>
    })}
    {!mini&&<div className="race-scale"><span>0</span><i/><span>{formatXP(max)}{metric==='Goal'?'%':' XP'}</span><Flag size={16}/></div>}
    {rows.length===1 && <p className="race-note">{group?'Invite a friend to this quest to race together.':'Your friends will appear here once they accept.'}</p>}
  </div>
}
function AddFriend(){
  const h=useHomeRace()
  return <button className="outline-btn race-add" onClick={access}><Plus size={17}/> Add friend{h?.requests?' · '+h.requests+' pending':''}</button>
}

export function RaceSidebar(){
  const h=useHomeRace()
  const [group,set]=useState(false)
  const map=useGame(s=>active(s.game))
  const party=map.party?.code===h?.code ? map.party:undefined
  return <div className="race-side">
    <div className="race-head"><h2><Users/>Friends · {h?.friends.length??0}</h2><Refresh/>
      <button className="race-icon" aria-label="Open Arena" onClick={()=>useGame.getState().set({page:'Arena',selected:''})}><ArrowUpRight size={18}/></button></div>
    <div className="race-tabs"><button aria-pressed={!group} onClick={()=>set(false)}>All friends</button>
      <button aria-pressed={group} onClick={()=>set(true)}>This quest</button></div>
    <RaceList mini group={group}/><AddFriend/>
    {party && !h?.sharing && <p className="race-note">Share your progress so your friend can see your cat and completed topics.</p>}
    {party && party.shape!==shape(map) && <p className="race-note">This edition has changed. Invite your friends again to follow the new topics.</p>}
    <ShareSettings mini/><Status/>
    {!!h?.friends.length&&<p className="race-note">Select a friend to view progress or invite them to this quest.</p>}
  </div>
}

export function RaceArena(){
  const h=useHomeRace()
  const {game:g,showRecap}=useGame()
  const [metric,set]=useState<Metric>('Season XP')
  const [group,filter]=useState(false)
  const rank=rankInfo(g.xp)
  const incoming=h?.board?.people.filter(p=>p.state==='received')??[]
  return <section className="view race-arena">
    <div className="race-head"><div><small>Season {g.seasonNumber} · Day {g.day} / 90</small><h1>90-Day Arena</h1></div>
      <Refresh/><AddFriend/></div>
    <div className="race-tabs"><button aria-pressed={!group} onClick={()=>filter(false)}>Friends · {h?.friends.length??0}</button>
      <button aria-pressed={group} onClick={()=>filter(true)}>This quest</button></div>
    <div className="race-columns">
      <div className="box race-main">
        <div className="race-head"><h2><Flag size={19}/> Friends’ race</h2>
          <div className="race-tabs">{(['Season XP','Today','Goal'] as const).map(k=>
            <button key={k} aria-pressed={metric===k} onClick={()=>set(k)}>{k}</button>)}</div>
        </div>
        <RaceList group={group} metric={metric}/>
        <p className="race-note">Equal scores share a rank. Each cat has its own lane.</p>
        {(!h?.account||h.error)&&<Status/>}
      </div>
      <div className="race-rail">
        <div className="box race-main"><h2>Rank ladder</h2>
          <div className="race-head"><Crest xp={g.xp} size={54}/><strong>{rank.name}</strong><code>{g.xp} XP</code></div>
          <Bar value={rank.progress}/><p>{rank.next?formatXP(rank.remaining)+' XP to '+rank.next.name:'Highest tier reached'}</p>
          <button className="outline-btn" onClick={()=>showRecap()}>Season recap and ranks</button>
        </div>
        <div className="box race-main"><h2>Friend requests · {incoming.length}</h2>
          {incoming.map(p=><button key={p.code} onClick={access}>@{p.handle} · Review request</button>)}
          {!incoming.length&&<p className="race-note">No pending friend requests.</p>}
          <button className="outline-btn" onClick={access}>Manage invitations</button>
        </div>
        {h?.account?<div className="box race-main"><ShareSettings/></div>:
          <button className="outline-btn" onClick={access}>Sign in or sign up</button>}
      </div>
    </div>
  </section>
}
