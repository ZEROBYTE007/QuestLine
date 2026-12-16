import { useState } from 'react'
import { ArrowUp, ArrowDown, Crown, Layers, Link2, ListChecks, NotebookPen, SquareCheck, X } from 'lucide-react'
import { active, useGame } from '../../store/useGameStore'
import { EditActions, studioEnd, reorderStudio } from '../../store/history'
import { Choice } from '../../productivity/Choice'
import { link } from '../../world'
import { connect, indexMap, moveQuest } from './layout'
import type { SkillNode } from '../../types/game'

export function Properties({n}:{n:SkillNode}) {
  const {game,patch,map,set,notify}=useGame()
  const m=active(game)
  const {phases,owner,loose}=indexMap(m)
  const peers=m.nodes.filter(t=>n.kind==='Quest'?t.kind==='Quest'&&owner.get(n.id)===owner.get(t.id):t.kind!=='Quest')
  const order=peers.indexOf(n)
  const [to,choose]=useState('')
  const phase=n.kind==='Phase',boss=n.kind==='Boss'||n.challenge
  const Icon=phase?Layers:boss?Crown:SquareCheck
  const deadline = new Date((game.lastDay+n.due)*86400000)
  const date=n.unscheduled||!Number.isFinite(+deadline)?'':deadline.toISOString().slice(0,10)
  const links=[n.resource??'',...n.resources??[]]
  const edges=new Set(m.edges.filter(e=>e.source===n.id).map(e=>e.target))
  const update=(data:Partial<SkillNode>)=>patch(n.id,data)
  const close=()=>set({selected:'',searchHit:undefined})
  return <div className="properties" onBlur={()=>studioEnd()}>
    <div className="row"><small><Icon/>{boss?'Boss':n.kind}{n.done?' · Completed':''}</small>
      <button title="Clear selection" aria-label="Clear selection" onClick={close}><X/></button>
    </div>
    {loose.has(n.id)&&<p className="studio-warning">Disconnected · {n.kind==='Quest'&&!owner.has(n.id)?'Assign a phase below.':'Link this branch to the first phase.'}</p>}
    {n.source&&<p title={n.source.text}>{m.pdfName} · p. {n.source.page}</p>}
    <label>Title<input value={n.title} maxLength={m.imported?2000:90} onChange={e=>update({title:e.target.value})}/></label>
    {!n.title.trim()&&<p role="alert">Add a title before exporting.</p>}
    {n.kind==='Quest'&&<label>Phase
      <Choice aria-label="Move to phase" value={owner.get(n.id)?.id??''} onChange={e=>{
        const parent=phases.find(p=>p.id===e.target.value)!
        if(parent===owner.get(n.id))return
        const change=moveQuest(m,n,parent)
        if(!change)return notify('Remove a link before adding another.')
        map(change)
        set({searchHit:{mapId:m.id,id:n.id,key:performance.now()}})
      }}>
        <option value="" disabled>Unassigned</option>
        {phases.map((p,i)=><option key={p.id} value={p.id}>{i+1}. {p.title}</option>)}
      </Choice></label>}
    <label>Description<textarea rows={3} value={n.prompt} maxLength={m.imported?8000:1600} onChange={e=>update({prompt:e.target.value})}/></label>
    {(!phase||!!n.steps.length)&&<div className="property-grid">
      <label>Base XP<input type="number" min="0" max="500" value={n.xp}
        onChange={e=>update({xp:Math.max(0,Math.min(500,Math.round(+e.target.value)))})}/></label>
      <label>Deadline<input type="date" min="0001-01-01" max="9999-12-31" value={date}
        onChange={e=>{const d=e.target.value;if(!d||/^\d{4}-/.test(d))update({due:d?Date.parse(d)/86400000-game.lastDay:0,unscheduled:!d})}}/></label>
    </div>}
    {n.kind==='Quest'&&<>
      <label className="step"><input type="checkbox" checked={!!n.optional} onChange={e=>update({optional:e.target.checked})}/>Optional quest</label>
      <label className="step"><input type="checkbox" checked={!!n.challenge} disabled={n.done} onChange={e=>update({challenge:e.target.checked})}/>Boss challenge · require proof</label>
    </>}
    {boss&&<label>Required proof<Choice value={n.proofType??'any'} aria-label="Required proof"
      onChange={e=>update({proofType:e.target.value as SkillNode['proofType']})}>
      <option value="any">Any proof</option><option value="image">Image</option>
      <option value="link">Project link</option><option value="text">Two lines of takeaways</option>
    </Choice></label>}
    {(!phase||n.steps.length>0)&&<details open={phase||undefined}>
      <summary><ListChecks/>{phase?'Phase tasks':'Checklist'}<code>{n.steps.filter(t=>t.trim()).length}</code></summary>
      {phase?n.steps.map((s,i)=><label key={i}>Task {i+1}<input value={s} maxLength={m.imported?2000:180}
        onChange={e=>update({steps:n.steps.map((v,j)=>i===j?e.target.value:v)})}/></label>):
        <label>One item per line<textarea rows={4} value={n.steps.join('\n')} onChange={e=>{
          const steps=e.target.value?e.target.value.split('\n'):[]
          const remaining=n.steps.map((s,i)=>({s,done:n.checked[i]}))
          const checked=steps.map(s=>{const i=remaining.findIndex(t=>t.s===s);return i>=0&&!!remaining.splice(i,1)[0].done})
          update({steps,checked})
        }}/></label>}
    </details>}
    <details><summary><NotebookPen/>Notes</summary>
      <textarea rows={4} aria-label="Notes" value={n.notes??''} maxLength={8000} onChange={e=>update({notes:e.target.value})}/>
    </details>
    <details><summary><Link2/>Learning resources<code>{links.filter(link).length}</code></summary>
      <label>One URL per line<textarea rows={3} value={links.join('\n')} placeholder="https://" onChange={e=>{
        const [resource,...resources]=e.target.value.split('\n')
        update({resource,resources})
      }}/></label>
      {links.some(s=>s&&!link(s))&&<p role="alert">Only valid HTTP and HTTPS links can be opened or exported.</p>}
    </details>
    {peers.length>1&&<div className="row order-control" title="Changes play order. Canvas positions and links stay in place.">
      <span>Play order · {order+1} of {peers.length}</span>
      <button aria-label="Move earlier" disabled={!order} onClick={()=>reorderStudio(n.id,peers[order-1].id)}><ArrowUp/></button>
      <button aria-label="Move later" disabled={order===peers.length-1} onClick={()=>reorderStudio(n.id,peers[order+1].id)}><ArrowDown/></button>
    </div>}
    <label>Connect to
      <Choice aria-label="Connect to" value={to} onChange={e=>choose(e.target.value)}>
        <option disabled value="">Choose a node</option>
        {m.nodes.filter(t=>t!==n&&!edges.has(t.id)).map(t=><option key={t.id} value={t.id}>{t.kind} · {t.title}</option>)}
      </Choice>
    </label>
    {to&&<button className="outline-btn" onClick={()=>{
      const edges=connect(m,{source:n.id,target:to})
      if(edges)map({edges})
      else notify('Choose a new link · 900 links maximum')
      choose('')
    }}><Link2/>Connect</button>}
    <EditActions node={n} map={m}/>
    <button className="black" onClick={close}>Done</button>
  </div>
}
