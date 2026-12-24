import type { Game } from '../types/game'
import { entries, locked } from './tasks'
import { phaseOf } from '../components/map/tasks'
import { backlog } from './challenges'
import { useGame } from '../store/useGameStore'

type Next =
  | {page:'Map';mapId:string;task:string;title:string;context:string}
  | {page:'Daily';challenge:string;backlog:boolean;title:string;context:string}
  | {page:'Focus';title:string;context:string}

export function nextStep(g:Game):Next|undefined {
  if(g.focus)return {page:'Focus',title:g.focus.label||'Focus timer',context:g.focus.end?'In progress':'Paused'}
  const resume=g.resume
  const maps=[...new Set([resume?.page==='Map'?g.maps.find(m=>m.id===resume.mapId):undefined,g.maps[g.active],...g.maps])]
  const daily=()=>{
    const challenges=g.challenges??[]
    const id=resume?.page==='Daily'?resume.challenge:g.activeChallenge
    for(const c of [challenges.find(c=>c.id===id),...challenges]){
      if(!c)continue
      const due=g.lastDay-c.start
      const missed=backlog(c,g.lastDay)[0]
      const preferBacklog=resume?.page==='Daily' && resume.challenge===c.id && resume.backlog
      for(const d of preferBacklog?[missed,due]:[due,missed]){
        const task=c.days[d]?.find(t=>!t.done)
        if(task)return {page:'Daily' as const,challenge:c.id,backlog:d!==due,title:task.title,
          context:c.name+' · '+(d===due?'Today':'Backlog · Day '+(d+1))}
      }
    }
  }
  if(resume?.page==='Daily'){
    const step=daily()
    if(step)return step
  }
  for(const m of maps){
    if(!m||locked(m))continue
    const todo=entries(m).filter(t=>!t.done)
    const current=phaseOf(m,m.current)?.id??m.current
    const pinned=resume?.page==='Map' && resume.mapId===m.id ? resume.task : ''
    const task=todo.find(t=>t.id===pinned)??todo.find(t=>!t.optional&&(phaseOf(m,t.id)?.id??t.id)===current)
      ??todo.find(t=>!t.optional)??todo[0]
    if(task)return {page:'Map',mapId:m.id,task:task.id,title:task.title,context:m.title}
  }
  return daily()
}

export function continueWork(step=nextStep(useGame.getState().game),remember=true){
  const s=useGame.getState()
  if(!step||s.setup)return
  const clear={center:undefined,selected:'',dialog:'',searchHit:undefined}
  if(step.page==='Focus')return s.set({...clear,dialog:'focus'})
  if(step.page==='Daily'){
    if(remember||s.game.activeChallenge!==step.challenge)
      s.save({activeChallenge:step.challenge,resume:{page:'Daily',challenge:step.challenge,backlog:step.backlog}})
    s.set({...clear,page:'Daily',dailyBacklog:step.backlog?step.challenge:'today',newChallenge:false})
  }else{
    const index=s.game.maps.findIndex(m=>m.id===step.mapId)
    if(index<0)return
    if(remember||s.game.active!==index)s.save({active:index,resume:{page:'Map',mapId:step.mapId,task:step.task}})
    s.set({...clear,page:'Map',searchHit:{mapId:step.mapId,id:step.task,key:performance.now()}})
  }
}
