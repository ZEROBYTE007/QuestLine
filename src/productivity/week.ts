import type { Game } from '../types/game'

export const dateLabel=(day:number)=>new Date(day*86400000).toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'})
export const monday=(day:number)=>day-((day+3)%7+7)%7
export function week(g:Game,start:number,through=start+6) {
  const days=Array.from({length:7},(_,i)=>{
    const day=start+i
    const {xp,tasks}=g.activityDays?.[day]??{xp:0,tasks:0}
    return {day,xp,tasks,checks:0,seconds:0}
  })
  for(const f of g.focusLog??[]) {
    const row=days[f.date-start]
    if(row)row.seconds+=f.seconds
  }
  for(const c of g.challenges??[]) c.days.forEach((tasks,i)=>{
    for(const task of tasks){
      const row=days[(task.completedDay??c.start+i)-start]
      if(row&&task.done)row.checks++
    }
  })
  const total={xp:0,tasks:0,seconds:0,checks:0,active:0}
  for(const row of days)if(row.day<=through){
    total.xp+=row.xp
    total.tasks+=row.tasks
    total.checks+=row.checks
    total.seconds+=row.seconds
    if(row.tasks||row.xp||row.checks||row.seconds)total.active++
  }
  return {days,...total}
}
