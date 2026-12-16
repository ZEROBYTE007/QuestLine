import type {Roadmap,SkillNode} from '../../types/game'
export function phaseOf(m:Roadmap,id:string){
 const phases=m.nodes.filter(n=>n.kind==='Phase')
 const direct=m.nodes.find(n=>n.id===id);if(direct&&direct.kind!=='Quest')return direct.kind==='Phase'?direct:undefined
 const incoming=new Set(m.edges.filter(e=>e.target===id).map(e=>e.source))
 const match=phases.find(p=>id===p.id||id.startsWith(p.id+':')||incoming.has(p.id))
 if(match)return match
 return undefined
}
export function tasks(m:Roadmap,p:SkillNode):SkillNode[]{
 const steps=p.steps.map((title,i):SkillNode=>({
   ...p,kind:'Quest',id:p.id+':'+i,title,done:p.done||!!p.checked[i],steps:[],checked:[],
   due:p.stepDue?.[i]??p.due,unscheduled:p.stepDue?.[i]==null&&p.unscheduled,
   prompt:`${p.title} · ${title}. Complete the exercise independently and verify the result.`,
   xp:Math.floor(p.xp/p.steps.length)+Number(i<p.xp%p.steps.length)
 }))
 const children=new Set(m.edges.filter(e=>e.source===p.id).map(e=>e.target))
 return [...steps,...m.nodes.filter(n=>n.kind==='Quest'&&children.has(n.id)&&phaseOf(m,n.id)===p)]
}
export function taskById(m:Roadmap,id:string){const phase=phaseOf(m,id);return m.nodes.find(n=>n.id===id)??(phase&&tasks(m,phase).find(n=>n.id===id))}
export function complete(m:Roadmap,n:SkillNode){
 const phase=phaseOf(m,n.id), checked=phase?.steps.map((_,i)=>phase.checked[i]||n.id===phase.id+':'+i)
 const nodes=m.nodes.map(v=>v.id===n.id?{...v,done:true,checked:v.steps.map(()=>true)}:v===phase&&checked?{...v,checked}:v)
 const chapters=nodes.filter(v=>v.kind!=='Quest'),index=chapters.findIndex(v=>v.id===phase?.id),p=chapters[index]
 const current=phaseOf(m,m.current)?.id??m.current
 const finished=p&&tasks({...m,nodes},p).every(q=>q.done)
 if(finished)p.done=true
 const next=finished?chapters.slice(index+1).find(v=>!v.done)??chapters.find(v=>!v.done)??p:undefined
 return {...m,nodes,current:next?.id??(n.kind==='Boss'?n.id:current)}
}
