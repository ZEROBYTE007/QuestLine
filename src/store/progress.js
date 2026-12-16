import { createId } from '../lib/id'
import {phaseOf,taskById,tasks} from '../components/map/tasks'
import {awardProfile, dailyPrize} from './profile'
import {day} from '../data/mockData'
import {seedSocial} from '../data/social'

import {changeDay} from './activity'

function savedActivity(g){
 let days={}
 const seen=new Set()
 for(const map of g.maps)for(const node of map.nodes){
   for(const award of [node.award,...Object.values(node.parts??{})]){
     if(!Number.isInteger(award?.day)||seen.has(award.key??award))continue
     seen.add(award.key??award)
     days=changeDay(days,award.day,award.xp,1)
   }
 }
 // Older saves may include daily XP without individual completion dates.
 if(g.daily)days[g.lastDay]={xp:g.daily,tasks:days[g.lastDay]?.tasks??0}
 return days
}

export function upgrade(g){
 g.activityDays??=savedActivity(g)
 const social=g.social??seedSocial(g.messages)
 if(!g.social)g.proofs.forEach((p,i)=>{
   social.interactions['proof-'+(g.proofs.length-i)]={liked:!!p.respected,comments:(p.comments||[]).map(c=>typeof c==='string'?c:(c.author||c.name||'You')+': '+c.text)}
   if(p.respected)p.respect=Math.max(0,p.respect-1)
   p.time=p.time??p.at
 })
 g.social=social
 for(const m of g.maps){
   for(const p of m.nodes.filter(n=>n.kind==='Phase')){
     if(p.done)p.checked=p.steps.map(()=>true)
     p.done=false; p.done=tasks(m,p).length>0&&tasks(m,p).every(q=>q.done||q.optional)&&tasks(m,p).some(q=>q.done)
   }
   m.current=phaseOf(m,m.current)?.id??m.current
 }
 return g
}
export function toggleTask(get,set,id,proof,step,mapId){
 get().roll()
 const {game:g,notify}=get(),index=mapId?g.maps.findIndex(v=>v.id===mapId):g.active,m=g.maps[index]
 if(!m||m.archivedAt||m.vacant)return
 const n=taskById(m,id)
 if(!n||n.kind==='Phase')return
 const undo=n.done
 if(!undo&&(n.kind==='Boss'||n.challenge)&&!proof){set({dialog:'proof',selected:id,pendingTask:{mapId:m.id,id}});return}
 const phase=phaseOf(m,id),part=!m.nodes.some(v=>v.id===id)
 const old=g.activity?.find(v=>v.kind==='completed'&&v.name==='You'&&v.roadmap===m.title&&v.title===n.title)
 const a=part?phase.parts?.[id]:n.award
 const from=phaseOf(m,m.current)?.id??m.current
 const rate=g.streak>=7?1.25:1, nominal=Math.round(n.xp*rate)
 const amount=undo?Math.min(g.xp,a?.xp??old?.xp??nominal):Math.max(0,Math.min(500-g.daily,nominal))
 const today=a?a.day===g.lastDay:old?new Date(old.at).toDateString()===new Date().toDateString():g.day===28
 const daily=Math.max(0,g.daily+(undo?(today?-amount:0):amount))
 const baseline=g.dayStart?.day===g.lastDay?g.dayStart:{day:g.lastDay,daily:g.daily,idleDays:g.idleDays,streak:g.streak}
 const restore=undo&&today&&daily===baseline.daily
 const award=undo?undefined:{from,day:day(),xp:amount,checks:n.checked,key:createId()}
 const nodes=m.nodes.map(v=>{
   if(v.id===id)return {...v,done:!undo,award,checked:undo?(step!=null?v.steps.map((_,i)=>i!==step):a?.checks??v.steps.map(()=>false)):v.steps.map(()=>true)}
   if(part&&v===phase)return {...v,done:false,parts:{...v.parts,[id]:award},checked:v.steps.map((_,i)=>id===v.id+':'+i?!undo:v.done||!!v.checked[i])}
   if(v===phase)return {...v,done:false,checked:v.done?v.steps.map(()=>true):v.checked}
   return v
 })
 const next={...m,nodes},chapters=nodes.filter(v=>v.kind!=='Quest')
 const p=chapters.find(v=>v.id===phase?.id)
 if(p){const list=tasks(next,p);p.done=list.every(t=>t.done||t.optional)&&list.some(t=>t.done)}
 const nextChapter=p?.done?chapters.slice(chapters.indexOf(p)+1).find(v=>!v.done):null
 const previous=phaseOf(m,a?.from??'')?.id??a?.from
 const valid=chapters.some(v=>v.id===previous)
 const base=p?.id??(n.kind==='Quest'?from:n.id)
 next.current=undo?(valid?previous:(old?chapters.find(v=>!v.done)?.id:undefined)??base):nextChapter?.id??base
 if(undo&&from!==base&&p&&!p.done&&(!valid||previous===from))next.current=base
 const delta=undo?-amount:amount
 const proofs=proof&&!undo?[{...proof,id:createId(),time:Date.now(),road:m.title,gain:amount,kind:'boss'},...g.proofs]:g.proofs
 const log=g.activityDays??savedActivity(g)
 const date=a?.day??g.lastDay
 const activityDays=undo&&!a&&!today?log:changeDay(log,date,delta,undo?(a?-1:0):1)
 const updated=awardProfile({...g,activityDays,maps:g.maps.map((v,i)=>i===index?next:v),proofs,dayStart:baseline,
  daily,xp:g.xp+delta,idleDays:restore?baseline.idleDays:undo?g.idleDays:0,
  streak:restore?baseline.streak:undo?g.streak:g.streak+Number(!g.daily&&!log[date]?.tasks),
  stats:{...g.stats,[m.category]:Math.max(0,g.stats[m.category]+delta)},
  activity:undo?g.activity?.filter(e=>e!==old):g.activity},!undo)
 const earned=updated.profile.coins>g.profile.coins
 const unlocked=updated.profile.badges.slice(g.profile.badges.length)
 set({game:updated,
  pendingTask:undefined,jump:index!==g.active||get().page!=='Map'||from===next.current?undefined:{who:'You',from,to:next.current,key:performance.now()},selected:'',dialog:''})
 const score = amount ? (undo ? '-' : '+') + amount + ' XP' : undo ? 'Reopened' : 'Saved'
 const cap = !undo && daily === 500
   ? (amount ? ' · Daily XP cap reached' : ' · Daily XP cap reached (no additional XP today)')
   : ''
 notify(score+' · '+n.title+(earned?' · +'+dailyPrize+' gold coins':'')+
   (updated.profile.achievementAlerts && unlocked.length?' · Unlocked '+unlocked.join(', '):'')+cap, undo?undefined:{mapId:m.id,id})
}
