import type { Game, Roadmap } from '../types/game'
import type { MapSnapshot, Graph } from '../backend/contracts'
import type { FriendSnapshot } from '../backend/cloud'
import { joinMap, identifySteps, splitMap } from '../backend/graph'
import { goalFor, type Outfit } from '../store/profile'
import { phaseOf, tasks } from '../components/map/tasks'
import { progress } from '../productivity/challenges'
import { createId } from '../lib/id'
import type { ActivityDays } from '../store/activity'
import { companionFor } from '../data/companions'

export type Friend = FriendSnapshot['people'][number]
type Goal = { title:string; stage:string; done:number; total:number; spot:number }
export type RaceSummary = {
  xp:number; life:number; season:number; day:number; streak:number; today:number; daily:number; goal:number
  cat:Outfit; activity:ActivityDays; history:{number:number;xp:number;peak:number}[]
  skills:Game['stats']; focus:Goal|null
  dailyList:{name:string;done:number;total:number;count:number;due:number}[]
}
type Track = Goal & { bits:string; shape:string }
export type RaceCard = { summary:RaceSummary; updated:string; tracks:Record<string,Track> }
export type Board = FriendSnapshot & {cards:Record<string,RaceCard>;sharing:boolean}

export function topics(m:Roadmap) {
  const chapters=m.nodes.filter(n=>n.kind!=='Quest')
  const groups=chapters.map(n=>({name:n.title, rows:n.kind==='Phase'?tasks(m,n):[n]}))
  const extra=m.nodes.filter(n=>n.kind==='Quest'&&!phaseOf(m,n.id))
  if (extra.length) groups.push({name:'Other quests',rows:extra})
  return groups
}

// Only compare matching editions. Studio edits should never put a cat on the wrong topic.
export function shape(m:Roadmap) {
  const text=JSON.stringify(topics(m).map(g=>[g.name,g.rows.map(t=>t.title)]))
  let h=2166136261
  for(let i=0;i<text.length;i++) h=Math.imul(h^text.charCodeAt(i),16777619)
  return text.length+'-'+(h>>>0).toString(36)
}
function describe(m:Roadmap) {
  const groups=topics(m)
  const id=phaseOf(m,m.current)?.id ?? m.current
  const spot=Math.max(0,m.nodes.filter(n=>n.kind!=='Quest').findIndex(n=>n.id===id))
  const rows=groups.flatMap(g=>g.rows)
  const done=rows.filter(t=>t.done).length
  const stage=done===rows.length&&done?'Complete':groups[spot]?.name ?? 'Getting started'
  const goal={title:m.title.slice(0,140),stage:stage.slice(0,120),spot,done,total:rows.length}
  return {goal,rows}
}

export function homeSnapshot(g:Game, code:string) {
  const active=g.maps[g.active]
  const challenges=g.challenges??[]
  const chosen=challenges.find(c=>c.id===g.activeChallenge)
  const ordered=chosen ? [chosen,...challenges.filter(c=>c!==chosen)] : challenges
  const tracks:Record<string,Track>={}
  for (const m of g.maps) {
    if (!m.party || m.party.code!==code || m.archivedAt || m.party.shape!==shape(m)) continue
    const {goal,rows}=describe(m)
    tracks[m.party.id]={...goal,shape:m.party.shape,bits:rows.map(r=>r.done?'1':'0').join('')}
  }
  const outfit=g.profile.outfit
  const summary:RaceSummary={
    xp:g.xp,life:g.lifetimeXp,season:g.seasonNumber,day:g.day,streak:g.streak,today:g.lastDay,daily:g.daily,goal:goalFor(g),
    cat:{coat:outfit.coat,collar:outfit.collar,accessory:outfit.accessory,effect:outfit.effect},
    activity:Object.fromEntries(Object.entries(g.activityDays??{}).filter(([d])=>+d>g.lastDay-365&&+d<=g.lastDay)
      .map(([d,v])=>[d,{xp:v.xp,tasks:v.tasks}])),
    history:g.seasonHistory.slice(0,20).map(({number,xp,peak})=>({number,xp,peak})),
    skills:{Tech:g.stats.Tech,Academics:g.stats.Academics,Fitness:g.stats.Fitness,Creative:g.stats.Creative},
    focus:active.vacant||active.archivedAt ? null : describe(active).goal,
    dailyList:ordered.slice(0,10).map(c=>{
      const {done,total}=progress(c), today=c.days[g.lastDay-c.start]??[]
      return {name:c.name,done,total,count:today.filter(t=>t.done).length,due:today.length}
    })
  }
  return {summary,tracks}
}

// Data is supplied by other devices. Ignore an invalid card without breaking the map.
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1e9
const label=(v:unknown)=>typeof v==='string'&&v.length<=180
const validGoal=(g:Goal)=>g && label(g.title)&&label(g.stage)&&count(g.spot)&&count(g.done)&&count(g.total)&&g.done<=g.total
export function readCards(data:Record<string,unknown>) {
  const result:Record<string,RaceCard>={}
  for(const [code,raw] of Object.entries(data)){
    const card=raw as RaceCard
    const s=card?.summary
    if (!s || !Number.isFinite(Date.parse(card.updated)) ||
        ![s.xp,s.life,s.season,s.day,s.streak,s.today,s.daily,s.goal].every(count) || !s.goal || s.today>1e6 ||
        !s.cat || ![s.cat.coat,s.cat.collar,s.cat.accessory,s.cat.effect].every(label) ||
        !s.skills || ![s.skills.Tech,s.skills.Fitness,s.skills.Academics,s.skills.Creative].every(count) ||
        !s.activity || !Object.values(s.activity).every(v=>v&&count(v.xp)&&count(v.tasks)) ||
        !Array.isArray(s.history) || !s.history.every(h=>h&&[h.number,h.peak,h.xp].every(count)) ||
        !Array.isArray(s.dailyList)||!s.dailyList.every(d=>d&&label(d.name)&&[d.count,d.due,d.done,d.total].every(count)) ||
        (s.focus!==null&&!validGoal(s.focus))) continue
    result[code]={summary:{...s,cat:{...s.cat,coat:companionFor(s.cat.coat)}},updated:card.updated,
      tracks:Object.fromEntries(Object.entries(card.tracks??{}).filter(([,t])=>validGoal(t)&&typeof t.bits==='string'&&/^[01]*$/.test(t.bits)&&t.bits.length===t.total&&label(t.shape)))}
  }
  return result
}

// Create a content-only copy with independent IDs. Keep notes, proof, links and files private.
export function invitationGraph(m:Roadmap):Graph {
  const {graph}=splitMap(identifySteps(m),'')
  const ids=new Map(graph.nodes.map(n=>[n.id,createId()]))
  return {...graph,id:createId(),revision:0,nodes:graph.nodes.map(n=>({
    id:ids.get(n.id)!,kind:n.kind,title:n.title,xp:n.xp,position:n.position,mobile:n.mobile,
    optional:n.optional,challenge:n.challenge,proofType:n.proofType,prompt:'',
    steps:n.steps.map(step=>({id:createId(),title:step.title})),
  })),edges:graph.edges.map(e=>({id:createId(),source:ids.get(e.source)!,target:ids.get(e.target)!}))}
}

export function homeMap(snapshot:MapSnapshot,code:string):Roadmap {
  const m:Roadmap=joinMap(snapshot.graph,snapshot.progress)
  // The original online editor created flat quest lists. Give those a playable phase.
  if (!m.nodes.some(n=>n.kind==='Phase')) {
    const id=createId()
    m.nodes.unshift({id,title:m.title,kind:'Phase',position:{x:80,y:60},steps:[],checked:[],prompt:'',xp:0,due:0,done:false})
    for(const n of m.nodes.filter(n=>n.kind==='Quest')) m.edges.push({id:createId(),source:id,target:n.id})
    m.current=id
  }
  return {...m,id:createId(),party:{id:snapshot.graph.id,code,shape:shape(m)}}
}
