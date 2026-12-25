import { HardDrive } from 'lucide-react'
import { ExportSave } from '../components/Recovery'
import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, Cloud, CloudCheck,
  CloudOff, Flag, Inbox, ListChecks, Play, RefreshCw, Trophy, Users, X } from 'lucide-react'
import { useGame } from '../store/useGameStore'
import { useHomeRace } from './Home'
import { backlog, progress } from '../productivity/challenges'
import { continueWork, nextStep } from '../productivity/continuity'
import { week, monday, dateLabel } from '../productivity/week'
import { useContinuity } from './useContinuity'

type Tab='Notifications'|'Weekly report'|'Cloud save'
const tabs:Tab[]=['Notifications','Weekly report','Cloud save']
const open=(center?:Tab)=>useGame.getState().set({center})
const minutes=(n:number)=>Math.round(n/60)+' min'
function useFeed(){
  const home=useHomeRace()
  const g=useGame(s=>s.game)
  const fallback=useContinuity(null,g.profile.id)
  const cloud=home?.cloud??fallback
  const items:{key:string;title:string;text:string;icon:typeof Bell;go:()=>void}[]=[]
  const social=()=>useGame.getState().set({center:undefined,page:'Social',dialog:'friends',selected:''})
  if(home && g.profile.chatAlerts)for(const r of home.rooms.filter(r=>r.unread)){
    const peer=home.friends.find(p=>r.members.includes(p.code))
    items.push({key:'chat-'+r.last,title:r.title||(peer?'@'+peer.handle:'Messages'),
      text:r.unread+' unread '+(r.unread===1?'message':'messages'),icon:Inbox,go:()=>{
        home.viewSocial(v=>({...v,room:r.id,messages:50}))
        useGame.getState().set({center:undefined,page:'Social',chatOpen:Date.now(),selected:''})
      }})
  }
  if(cloud.change)items.push({key:'save-'+cloud.meta?.revision,title:cloud.change==='new'?'Newer cloud save':'Two saves need review',
    text:'Review your progress before continuing.',icon:Cloud,go:()=>open('Cloud save')})
  for(const p of home?.board?.people??[]){
    if(p.state==='received')items.push({key:'request-'+p.code,title:'Friend request',text:p.name+' · @'+p.handle,icon:Users,go:social})
  }
  for(const m of home?.board?.maps??[]){
    if(!m.outgoing&&!m.joined)items.push({key:'invite-'+m.code+'-'+m.id,title:'Quest invitation',text:'@'+m.handle+' · '+m.title,icon:Flag,go:social})
    if(m.outgoing&&m.joined)items.push({key:'joined-'+m.code+'-'+m.id,title:'@'+m.handle+' joined your quest',text:m.title,icon:Flag,go:social})
  }
  const start=monday(g.lastDay)
  const previous=week(g,start-7)
  if(previous.active)items.push({key:'report-'+start,title:'Last week’s report is ready',
    text:previous.xp+' XP · '+previous.active+' active days · '+minutes(previous.seconds),icon:CalendarDays,
    go:()=>useGame.getState().set({center:'Weekly report',reportStart:start-7})})
  for(const c of g.challenges??[]){
    const count=backlog(c,g.lastDay).reduce((n,d)=>n+c.days[d].filter(t=>!t.done).length,0)
    const go=()=>continueWork({page:'Daily',challenge:c.id,backlog:!!count,title:c.name,context:''})
    if(count)items.push({key:'due-'+c.id+'-'+g.lastDay,title:c.name,text:count+' in backlog',icon:ListChecks,go})
    const badge=progress(c)
    if(g.profile.achievementAlerts&&badge.finish)items.push({key:'badge-'+c.id+'-'+badge.accomplishment,
      title:(badge.accomplishment?'Accomplishment':'Finish')+' badge earned',text:c.name+' · '+badge.percent+'%',icon:Trophy,go})
  }
  if(g.profile.achievementAlerts){
    for(const name of g.profile.badges.filter(n=>!['Explorer','Finish','Accomplishment'].includes(n))){
      items.push({key:'badge-'+name,title:name,text:'New profile badge',icon:Trophy,
        go:()=>useGame.getState().set({center:undefined,page:'Profile',profileTab:'Overview'})})
    }
  }
  for(const p of home?.friends??[])items.push({key:'friends-'+p.code,title:'Connected with @'+p.handle,
    text:'View profile and progress',icon:Users,go:()=>{open();home?.visit(p.code)}})
  const list=items.slice(0,100).map(item=>({...item,read:cloud.receipts.includes(item.key)}))
  return {list,unread:list.filter(i=>!i.read),mark:cloud.sync.mark}
}

export function BellButton(){
  const {unread}=useFeed()
  return <button className="vnotice" title="Notifications" aria-label="Notifications" onClick={()=>open('Notifications')}>
    <Bell/>{!!unread.length&&<b>{unread.length>9?'9+':unread.length}</b>}
  </button>
}

function Notices(){
  const {list,unread,mark}=useFeed()
  const [only,toggle]=useState(false)
  const shown=only?unread:list
  return <>
    <div className="pc-row">
      <button className="pc-sub" aria-pressed={only} onClick={()=>toggle(!only)}>{only?'Show all':'Unread · '+unread.length}</button>
      <button className="pc-text" disabled={!unread.length} onClick={()=>mark(unread.map(i=>i.key))}><Check size={16}/>Mark all read</button>
    </div>
    {!shown.length&&<div className="pc-empty"><Inbox/><h3>You’re caught up</h3>
      <p>Friend requests, shared quests, badges and weekly reports appear here.</p></div>}
    <div className="pc-feed">{shown.map(i=><button key={i.key} data-read={i.read}
      onClick={()=>{mark([i.key]);i.go()}}><i><i.icon size={18}/></i>
      <span><strong>{i.title}</strong><small>{i.text}</small></span>
      {!i.read&&<em aria-label="Unread"/>}<ArrowUpRight size={16}/></button>)}</div>
  </>
}

function Report(){
  const {game:g,reportStart,set}=useGame()
  const now=monday(g.lastDay)
  const start=Math.min(reportStart??now,now)
  const current=week(g,start,g.lastDay)
  const prior=week(g,start-7,Math.min(start+6,g.lastDay)-7)
  const [choice,choose]=useState<'XP'|'Tasks'|'Focus'>()
  const metric=choice??(current.xp||!current.active?'XP':current.checks+current.tasks?'Tasks':'Focus')
  const measure=(d:typeof current | typeof current.days[number])=>
    metric==='Tasks'?d.checks+d.tasks:metric==='Focus'?Math.round(d.seconds/60):d.xp
  const amount=(value:number)=>value.toLocaleString()+' '+(metric==='Focus'?'min':metric==='XP'?'XP':value===1?'task':'tasks')
  const max=Math.max(...current.days.map(measure),1)
  const delta=measure(current)-measure(prior)
  const [picked,pick]=useState<number>()
  const selected=current.days.find(d=>d.day===picked)??current.days[Math.min(6,g.lastDay-start)]
  return <>
    <div className="pc-row">
      <button aria-label="Previous week" className="pc-icon" onClick={()=>set({reportStart:start-7})}><ChevronLeft/></button>
      <strong>{dateLabel(start)} – {dateLabel(start+6)} · {new Date((start+6)*86400000).getUTCFullYear()}</strong>
      <button aria-label="Next week" disabled={start===now} className="pc-icon" onClick={()=>set({reportStart:start+7})}><ChevronRight/></button>
    </div>
    <section className="pc-chart">
      <div className="pc-chart-head">
        <h3>{amount(measure(current))}</h3>
        <div className="pc-modes" role="group" aria-label="Chart metric">
          {(['XP','Tasks','Focus'] as const).map(k=><button key={k} aria-pressed={metric===k} onClick={()=>choose(k)}>{k}</button>)}
        </div>
      </div>
      <p>{delta===0?'Same as ':amount(Math.abs(delta))+' '+(delta>0?'more':'less')+' than '}{start===now?'this time last week':'the previous week'}</p>
      <div className="pc-bars">{current.days.map((d,i)=><button key={d.day} disabled={d.day>g.lastDay}
        aria-pressed={d===selected} aria-label={dateLabel(d.day)+' · '+amount(measure(d))} onClick={()=>pick(d.day)}>
        <span><i style={{height:measure(d)/max*100+'%'}}/></span>{['M','T','W','T','F','S','S'][i]}
      </button>)}</div>
      <small aria-live="polite">{dateLabel(selected.day)} · {selected.xp} XP · {selected.tasks} {selected.tasks===1?'quest':'quests'} · {selected.checks} daily {selected.checks===1?'task':'tasks'} · {minutes(selected.seconds)}</small>
    </section>
    <div className="pc-metrics">{[[current.tasks,'Map quests'],[current.checks,'Daily tasks'],[minutes(current.seconds),'Focused'],[current.active+' / 7','Active days']].map(([value,label])=>
      <div key={label}><b>{value}</b><small>{label}</small></div>)}</div>
    <p>{current.active?'Select a day to see its totals.':'No recorded activity this week.'} Daily tasks completed before tracking began count on their scheduled date.</p>
    {start!==now&&<button className="pc-sub" onClick={()=>set({reportStart:now})}>Return to this week</button>}
    <Resume/>
  </>
}

function Resume(){
  const g=useGame(s=>s.game)
  const step=nextStep(g)
  return step?<button className="pc-next" onClick={()=>continueWork(step)}>
    <i><Play size={17}/></i><span><small>Continue · {step.context}</small><strong>{step.title}</strong></span><ArrowUpRight size={18}/>
  </button>:null
}

function SavePanel(){
  const home=useHomeRace()
  const {game:g,setup,storageWarning,recovery,set}=useGame()
  const [confirm,ask]=useState<{kind:'download'|'upload';revision:number}>()
  if(!home?.ready)return <div className="pc-empty"><Cloud/><h3>Play on another device</h3>
    <p>Sign in with the same Questline account on both devices to connect your progress.</p>
    <button className="pc-primary" onClick={()=>set({center:undefined,page:'Social',selected:''})}>Open Social</button></div>
  const {sync,meta,linked,busy,pending,error,change}=home.cloud
  const rev=meta?.revision??0
  const blocked=busy||!!storageWarning||!!recovery||!meta
  const review=confirm&&confirm.revision===rev
  return <>
    <div className="pc-row"><h3>@{home.account?.profile.handle}</h3>
      <button className="pc-icon" aria-label="Refresh cloud save" disabled={busy} onClick={sync.refresh}><RefreshCw/></button>
    </div>
    <div className="pc-chart" role="status">
      <strong>{busy?'Syncing…':change==='conflict'?'Both devices made changes':change?'Newer cloud save available':
        !meta?'Checking for a save…':linked?pending?'Changes pending':'Cloud save on':rev?'Cloud save available':'Save your progress across devices'}</strong>
      {meta?.savedAt&&<p>Cloud · {new Date(meta.savedAt).toLocaleString()}</p>}
      {!setup&&<p>This device · {g.lifetimeXp.toLocaleString()} XP · {g.maps.filter(m=>!m.vacant).length} roadmaps · {g.challenges?.length??0} challenges</p>}
    </div>
    <p>Sync roadmaps and their contents, Daily, rewards, your cat, completed focus sessions and your last task. Personal notes, proofs, photos and active timers stay on this device.</p>
    <p>Use a personal browser. Local progress remains here after sign-out. One private save per account, up to 384 KiB.</p>
    {(error||storageWarning||recovery)&&<p role="alert">{storageWarning||(recovery?'Resolve the local recovery warning first.':error)}</p>}
    {review ? <>
      <strong>{confirm.kind==='upload'?'Replace your cloud progress with this device’s progress?':'Replace progress on this device with your cloud save?'}</strong>
      <p>This connects automatic saving. The two versions won’t be merged.</p>
      <button className="pc-primary" disabled={blocked} onClick={()=>{
        ask(undefined)
        if(confirm.kind==='upload')void sync.upload(rev)
        else void sync.download(rev)
      }}>{confirm.kind==='upload'?'Replace cloud save':'Load cloud save'}</button>
      <button className="pc-sub" onClick={()=>ask(undefined)}>Cancel</button>
    </> : <>
      {rev>0&&(!linked||change)&&<button className="pc-primary" disabled={blocked}
        onClick={()=>setup?void sync.download(rev):ask({kind:'download',revision:rev})}>
        {setup?'Continue from cloud':'Use cloud save'}</button>}
      {!setup&&(!linked||change||pending||error)&&<button className={rev>0?'pc-sub':'pc-primary'} disabled={blocked}
        onClick={()=>rev>0&&(!linked||change)?ask({kind:'upload',revision:rev}):void sync.upload(rev)}>
        {rev>0&&(!linked||change)?'Keep this device’s progress':linked?'Save now':'Enable cloud save'}</button>}
      {linked&&<button className="pc-sub" disabled={busy} onClick={sync.pause}>Pause on this device</button>}
    </>}
    {!setup&&<ExportSave label="Download local backup"/>}
  </>
}

export function CloudEntry(){
  const cloud=useHomeRace()?.cloud
  if(!cloud?.meta?.revision||cloud.linked&&!cloud.change)return null
  return <button className="ql-primary" onClick={()=>open('Cloud save')}><Cloud size={16}/> {cloud.change?'Review cloud progress':'Continue from cloud'}</button>
}

export function ProfileTools(){
  const g=useGame(s=>s.game)
  const home=useHomeRace()
  const summary=week(g,monday(g.lastDay),g.lastDay)
  return <section className="pc-tools" aria-label="Your progress">
    <Resume/>
    <button onClick={()=>open('Weekly report')}><CalendarDays size={19}/><span><strong>Weekly report</strong>
      <small>{summary.xp} XP · {summary.active} active {summary.active===1?'day':'days'}</small></span><ChevronRight size={16}/></button>
    {!g.demo&&<button onClick={()=>open('Cloud save')}><Cloud size={19}/><span><strong>Cloud save</strong>
      <small>{home?.cloud.change?'Review changes':home?.cloud.linked?'Connected':home?.cloud.meta?.revision?'Save available':'Set up sync'}</small></span><ChevronRight size={16}/></button>}
  </section>
}

export function SaveIndicator(){
  const {saving,storageWarning,game}=useGame()
  const cloud=useHomeRace()?.cloud
  const status=storageWarning?'Save failed':saving?'Saving':cloud?.change?'Review saves':
    cloud?.linked?cloud.error?'Sync paused':cloud.busy||!cloud.meta?'Syncing':cloud.pending?'Pending':'Synced':'Saved locally'
  const Icon=storageWarning||cloud?.error?CloudOff:cloud?.linked?CloudCheck:HardDrive
  return <button className="save-state pc-state" data-warning={!!storageWarning||!!cloud?.change}
    title={storageWarning||status} aria-label={status} onClick={()=>open(game.demo?'Weekly report':'Cloud save')}>
    <Icon size={16}/><span>{status}</span></button>
}

export function ActivityCenter(){
  const {center,setup,game,set}=useGame()
  const ref=useRef<HTMLDialogElement>(null)
  const home=useHomeRace()
  useEffect(()=>{
    if(!center)return
    const dialog=ref.current!
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0
    if(center!=='Weekly report'&&home?.ready)void home.cloud.sync.refresh()
    if(center!=='Weekly report')set({reportStart:undefined})
  },[center])
  useEffect(()=>{if(!center)set({reportStart:undefined})},[center])
  if(!center)return null
  return <dialog ref={ref} className="pc-center" aria-label="Activity center"
    onCancel={()=>open()} onClick={e=>{if(e.target===ref.current)open()}}>
    <article>
      <div className="pc-row"><h2>{center}</h2><button className="pc-icon" aria-label="Close activity" onClick={()=>open()}><X/></button></div>
      {!setup&&!game.demo&&<div role="group" className="pc-tabs" aria-label="Activity views">{tabs.map((t,i)=>
        <button key={t} aria-pressed={t===center} onClick={()=>open(t)}>{['Inbox','Weekly','Cloud'][i]}</button>)}</div>}
      {center==='Notifications'?<Notices/>:center==='Cloud save'?<SavePanel key={home?.code}/>:<Report/>}
    </article>
  </dialog>
}
