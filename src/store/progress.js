import { createId } from '../lib/id'
import { stepIdsFor } from '../backend/steps'
import {phaseOf,taskById,tasks} from '../components/map/tasks'
import {awardProfile} from './profile'
import {availableXP, banked, dailyCap, levelFor, rank} from './season'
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
 const {game:g,notify,page}=get()
 const result=transitionTask(g,id,proof,step,mapId)
 if(!result)return
 if(result.kind==='proof'){set({dialog:'proof',selected:id,pendingTask:{mapId:result.mapId,id}});return}
 const {game,from,to,index,message,undo}=result
 set({game,pendingTask:undefined,jump:index!==g.active||page!=='Map'||from===to?undefined:{who:'You',from,to,key:performance.now()},selected:'',dialog:''})
 notify(message,undo?undefined:{mapId:result.mapId,id})
}

// Both the interactive store and the B01 adapters use this single reward path.
export function transitionTask(g,id,proof,step,mapId){
 const index=mapId?g.maps.findIndex(v=>v.id===mapId):g.active,m=g.maps[index]
 if(!m||m.archivedAt||m.vacant)return
 const n=taskById(m,id)
 if(!n||n.kind==='Phase')return
 const undo=n.done, boss=n.kind==='Boss'||n.challenge
 const phase=phaseOf(m,id),part=!m.nodes.some(v=>v.id===id)
 const old=g.activity?.find(v=>v.kind==='completed'&&v.name==='You'&&v.roadmap===m.title&&v.title===n.title)
 const a=(part?phase.parts?.[id]:n.award)??(undo?{day:-1,xp:old?.xp??0}:undefined)
 const review=banked(g,a)
 if(!undo&&boss&&!proof&&!review)return {kind:'proof',mapId:m.id}
 const from=phaseOf(m,m.current)?.id??m.current
 const amount=review?0:undo?Math.min(g.xp,g.daily,a.xp):availableXP(g,n)
 const delta=undo?-amount:amount
 const daily=g.daily+delta
 const baseline=g.dayStart?.day===g.lastDay?g.dayStart:{day:g.lastDay,daily:g.daily,idleDays:g.idleDays,streak:g.streak}
 const restore=undo&&!review&&daily===baseline.daily
 const award=review?a:undo?undefined:{from,day:g.lastDay,season:g.seasonNumber,xp:amount,checks:n.checked,key:createId()}
 const nodes=m.nodes.map(v=>{
   if(v.id===id)return {...v,stepIds:stepIdsFor(v),done:!undo,award,checked:undo?(step!=null?v.steps.map((_,i)=>i!==step):a?.checks??v.steps.map(()=>false)):v.steps.map(()=>true)}
   if(part&&v===phase)return {...v,stepIds:stepIdsFor(v),done:false,parts:{...v.parts,[id]:award},checked:v.steps.map((_,i)=>id===v.id+':'+i?!undo:v.done||!!v.checked[i])}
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
 const proofs=proof&&!undo&&!review?[{...proof,id:createId(),time:Date.now(),road:m.title,gain:amount,kind:'boss'},...g.proofs]:g.proofs
 const log=g.activityDays??savedActivity(g)
 const countDelta=review?0:undo?-1:1
 const activityDays=review?log:changeDay(log,g.lastDay,delta,countDelta)
 const updated=awardProfile({...g,resume:{page:'Map',mapId:m.id,task:undo?id:undefined},activityDays,maps:g.maps.map((v,i)=>i===index?next:v),proofs,dayStart:baseline,
  daily,xp:g.xp+delta,lifetimeXp:g.lifetimeXp+delta,seasonPeak:Math.max(g.seasonPeak,g.xp+delta),
  seasonTasks:Math.max(0,g.seasonTasks+countDelta),seasonBosses:Math.max(0,g.seasonBosses+(boss?countDelta:0)),
  idleDays:restore?baseline.idleDays:undo||review?g.idleDays:0,
  streak:restore?baseline.streak:g.streak+Number(delta>0&&!g.daily),
  stats:{...g.stats,[m.category]:Math.max(0,g.stats[m.category]+delta)},
  activity:undo&&!review?g.activity?.filter(e=>e!==old):g.activity},!undo&&!review)
 const earned=updated.profile.coins-g.profile.coins
 const unlocked=updated.profile.badges.slice(g.profile.badges.length)
 const score = review ? (undo?'Reopened for review':'Reviewed')+' · XP kept' :
   amount ? (undo ? '-' : '+') + amount + ' XP' : undo ? 'Reopened' : 'Saved'
 const cap = !review && !undo && daily === dailyCap
   ? (amount ? ' · Daily XP cap reached' : ' · Daily XP cap reached (no additional XP today)')
   : ''
 const promotion=delta>0&&rank(g.xp)!==rank(updated.xp)?' · Rank up to '+rank(updated.xp):''
 const levelUp=levelFor(updated)>levelFor(g)?' · Level '+levelFor(updated):''
 const message=score+' · '+n.title+promotion+levelUp+(earned?' · +'+earned+' gold coins':'')+
   (updated.profile.achievementAlerts && unlocked.length?' · Unlocked '+unlocked.join(', '):'')+cap
 return {kind:'updated',game:updated,from,to:next.current,index,undo,message,mapId:m.id}
}
