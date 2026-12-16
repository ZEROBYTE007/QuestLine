import {useEffect, useRef, useState} from 'react'
import { Check, ChevronRight, Circle, Crown, Layers, Link2Off, Search, X } from 'lucide-react'
import { active, useGame } from '../../store/useGameStore'
import type { SkillNode } from '../../types/game'
import type { indexMap } from './layout'

export function Outline({index,focus,close}:{index:ReturnType<typeof indexMap>,focus:(id:string)=>void,close:()=>void}) {
  const {game,selected}=useGame(), m=active(game)
  const [query,search]=useState(''), [folded,fold]=useState<string[]>([])
  const root=useRef<HTMLDivElement>(null)
  const {owner,children,loose}=index
  const term=query.trim().toLowerCase()
  const match=(n:SkillNode)=>[n.title,n.challenge?'Boss':n.kind,n.notes,n.prompt,...n.steps].join(' ').toLowerCase().includes(term)
  const results=m.nodes.filter(match)
  useEffect(()=>{
    const parent=owner.get(selected)
    if (parent) fold(prev=>prev.filter(id=>id!==parent.id))
    const frame=requestAnimationFrame(()=>root.current?.querySelector('[aria-current=true]')?.scrollIntoView?.({block:'nearest'}))
    return ()=>cancelAnimationFrame(frame)
  },[selected])
  function row(n:SkillNode,sub=false) {
    const Icon=n.kind==='Phase'?Layers:n.challenge||n.kind==='Boss'?Crown:Circle
    const items=children.get(n.id)??[], open=!!term||!folded.includes(n.id)
    if (!sub&&!match(n)&&!items.some(match)) return null
    return <div key={n.id} className={sub?'outline-child':'outline-group'}>
      <div className="outline-item" aria-current={selected===n.id}>
        {!!items.length && !term ?
          <button className="outline-fold" aria-label={'Toggle '+n.title} aria-expanded={open}
            onClick={()=>fold(open?[...folded,n.id]:folded.filter(id=>id!==n.id))}><ChevronRight/></button> : !sub && <i/>}
        <button title={n.title} onClick={()=>focus(n.id)}>
          <Icon/><span>{n.title||'Untitled'}</span>
          {loose.has(n.id)?<Link2Off aria-label="Disconnected"/>:n.done?<Check/>:items.length>0?<code>{items.length}</code>:null}
        </button>
      </div>
      {open&&items.filter(q=>!term||match(q)||match(n)).map(q=>row(q,true))}
    </div>
  }
  return <div className="studio-outline" role="region" aria-label="Roadmap outline">
    <div className="row"><h2>Outline</h2><button aria-label="Close outline" onClick={close}><X/></button></div>
    <label className="outline-filter"><Search/><input type="search" aria-label="Filter outline" placeholder="Find a node" value={query}
      onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&results.length)focus(results[0].id)}}/></label>
    <div className="outline-scroll" ref={root}>
      {m.nodes.filter(n=>n.kind!=='Quest').map(n=>row(n))}
      {m.nodes.some(n=>n.kind==='Quest'&&!owner.has(n.id)&&match(n))&&<small>Unassigned</small>}
      {m.nodes.filter(n=>n.kind==='Quest'&&!owner.has(n.id)).map(n=>row(n))}
      {!results.length&&<p>No matches</p>}
    </div>
    <div className="outline-stats"><code>{m.nodes.length} nodes · {m.edges.length} links</code>
      {loose.size>0&&<button onClick={()=>focus([...loose][0])}><Link2Off/>{loose.size} disconnected</button>}
    </div>
  </div>
}
