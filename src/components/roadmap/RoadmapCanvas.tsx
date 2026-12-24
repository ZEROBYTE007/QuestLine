import {
  ReactFlow, ReactFlowProvider, Handle, Position, ViewportPortal,
  useReactFlow, MarkerType, type Node, type NodeProps, type XYPosition,
  type Connection, type Edge, useViewport, BaseEdge, type EdgeProps
} from '@xyflow/react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Crown, Layers, Link2Off, Maximize, Minus, Plus, SquareCheck, Scan, X } from 'lucide-react'
import { active, useGame } from '../../store/useGameStore'
import { studioEnd, qAsk } from '../../store/history'
import { canEdit } from '../../world'
import type { SkillNode } from '../../types/game'
import { CatJumpOverlay } from '../cat/CatJumpOverlay'
import { RippleDotGrid } from '../map/RippleDotGrid'
import { CreativeToolbar } from './CreativeToolbar'
import { Outline } from './Outline'
import { NodeInspector } from './NodeInspector'
import { connect, height, indexMap, positionsFor, vacant, width } from './layout'

type Card = Node<{
  n:SkillNode
  number?:number
  count:number
  selected:boolean
  loose:boolean
  marked:boolean
  edit:boolean
}>
const Tile=memo(function Tile({data}:NodeProps<Card>){
  const {n,number,count,selected,loose,marked}=data
  const [typing,type]=useState(false)
  const patch=useGame(s=>s.patch)
  const boss=n.kind==='Boss'||n.challenge
  const Icon=n.kind==='Phase'?Layers:boss?Crown:SquareCheck
  return <div className="studio-node" data-kind={boss?'Boss':n.kind} data-active={selected}
    data-loose={loose} data-match={marked} title={n.title}>
    <Handle type="target" position={Position.Left}/>
    <Handle type="target" id="leaf" position={Position.Top}/>
    <div className="node-meta"><Icon/><small>{boss?'Boss':n.kind}{number!==undefined?' '+String(number+1).padStart(2,'0'):''}</small>
      {loose?<Link2Off aria-label="Disconnected"/>:n.done?<Check aria-label="Complete"/>:null}
    </div>
    {typing&&selected&&data.edit?
      <input autoFocus className="node-title nodrag nopan" aria-label="Edit title" value={n.title} maxLength={n.source?2000:90}
        onFocus={e=>e.target.select()} onChange={e=>patch(n.id,{title:e.target.value})}
        onBlur={()=>{studioEnd();type(false)}} onClick={e=>e.stopPropagation()}
        onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape'){e.stopPropagation();e.currentTarget.blur()}}}/>:
      <b onDoubleClick={()=>{if(data.edit)type(true)}}>{n.title||'Untitled'}</b>}
    <code>{n.kind==='Phase'?count+' task'+(count===1?'':'s'):n.xp+' XP'+(n.optional?' · Optional':n.unscheduled?'':n.due===0?' · Today':n.due<0?' · Overdue':' · '+n.due+'d')}</code>
    <Handle type="source" position={Position.Right}/>
    <Handle type="source" id="branch" position={Position.Bottom}/>
  </div>
})
const nodeTypes={skill:Tile}
// Route stacked siblings around the left edge of their cards.
function Branch({sourceX:x,sourceY:y,targetX:u,targetY:v,...edge}:EdgeProps) {
  const lane=Math.min(x-width/2+12,u-24)
  const path='M '+x+' '+y+' V '+(y+12)+' Q '+x+' '+(y+22)+' '+(x-10)+' '+(y+22)+' H '+(lane+10)+
    ' Q '+lane+' '+(y+22)+' '+lane+' '+(y+32)+' V '+(v-10)+' Q '+lane+' '+v+' '+(lane+10)+' '+v+' H '+u
  return <BaseEdge id={edge.id} path={path} style={edge.style} markerEnd={edge.markerEnd} interactionWidth={20}/>
}
function Spine({sourceX:x,sourceY:y,targetX:u,targetY:v,...e}:EdgeProps) {
  const lane=Math.min(x,u)-width/2-30
  return <BaseEdge id={e.id} path={['M',x,y,'v',12,'H',lane,'V',v-18,'H',u,'V',v].join(' ')} style={e.style} markerEnd={e.markerEnd} interactionWidth={20}/>
}
// Route links that skip a column above the cards, including return links.
function Bridge({sourceX:x,sourceY:y,targetX:u,targetY:v,...e}:EdgeProps) {
  const lane=Math.min(y,v)-146
  const step=u>x?1:-1
  const path=['M',x,y,'h',9,'q',10,0,10,-10,'V',lane+10,'q',0,-10,step*10,-10,
    'H',u-19-step*10,'q',step*10,0,step*10,10,'V',v-10,'q',0,10,10,10,'H',u].join(' ')
  return <BaseEdge id={e.id} path={path} style={e.style} markerEnd={e.markerEnd} interactionWidth={20}/>
}
const edgeTypes={branch:Branch,spine:Spine,bridge:Bridge}
function Scale(){const {zoom}=useViewport();return <code>{Math.round(zoom*100)}%</code>}
function StudioGrid() {
  const viewport = useViewport()
  return <RippleDotGrid viewport={viewport}/>
}

function Graph(){
  const {game,selected,set,map,patch,searchHit,searchMatches,notify,page}=useGame(), m=active(game)
  const edit=page==='Studio' && canEdit(game)
  const [mobile,resize]=useState(innerWidth<=1023)
  const [left,showLeft]=useState(innerWidth>1023),[right,showRight]=useState(innerWidth>1023||!!selected)
  const lastSelection=useRef(selected)
  useEffect(()=>{
    if(mobile && !selected && lastSelection.current)showRight(false)
    lastSelection.current=selected
  },[mobile,selected])
  const [drag,setDrag]=useState<{id:string,pos:XYPosition}>()
  const canvas=useRef<HTMLDivElement>(null)
  const api=useReactFlow(), duration=game.profile.animations?240:0
  const index=useMemo(()=>indexMap(m),[m])
  const points=useMemo(()=>positionsFor(m,mobile),[m,mobile])
  const position=(id:string)=>drag?.id===id?drag.pos:points.get(id)!
  const resolved=index.byId.has(selected)?selected:index.phases.find(n=>selected.startsWith(n.id+':'))?.id
  function pan(x:number,y:number,zoom:number,ms=duration) {
    const el=canvas.current
    if(el) api.setViewport({x:el.clientWidth/2-x*zoom,y:el.clientHeight/2-y*zoom,zoom},{duration:ms})
  }
  function center(id:string) {
    const point=points.get(id)
    if (point) pan(point.x,point.y,Math.max(.96,api.getZoom()))
  }
  function focus(id:string){
    set({selected:id,searchHit:{mapId:m.id,id,key:performance.now()}})
    showRight(true)
    if (mobile) showLeft(false)
  }
  function fit(animate=true) {
    const el=canvas.current
    if(!el||!points.size)return
    const coords=[...positionsFor(active(useGame.getState().game),mobile).values()]
    const xs=coords.map(p=>p.x),ys=coords.map(p=>p.y)
    const x=Math.min(...xs)-width/2-28,y=Math.min(...ys)-height/2-145
    const w=Math.max(...xs)+width/2+28-x,h=Math.max(...ys)+height/2+80-y
    pan(x+w/2,y+h/2,Math.min(1.21,el.clientWidth/w,el.clientHeight/h),animate?duration:0)
  }
  useEffect(()=>{
    const change=()=>{const next=innerWidth<=1023; if(next!==mobile){resize(next);showLeft(!next);showRight(!next)}}
    const key=(e:KeyboardEvent)=>{
      const state=useGame.getState()
      if(e.key!=='Escape'||e.defaultPrevented||state.dialog||state.qRequest)return
      if(mobile){showLeft(false);showRight(false)}
      set({selected:'',searchHit:undefined})
    }
    addEventListener('resize',change);addEventListener('keydown',key)
    return ()=>{removeEventListener('resize',change);removeEventListener('keydown',key)}
  },[mobile])
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      if(resolved) center(resolved)
      else if(mobile||m.nodes.length>15) {
        const p=points.get(m.current)??points.get(m.nodes[0]?.id)
        if(p)pan(p.x+(mobile?0:100),p.y+88,mobile?.86:.9,0)
      } else fit(false)
    })
    return ()=>cancelAnimationFrame(frame)
  },[mobile,m.id])
  useEffect(()=>{
    if(!searchHit||searchHit.mapId!==m.id)return
    showRight(true)
    if(mobile)showLeft(false)
    const frame=requestAnimationFrame(()=>center(searchHit.id))
    return ()=>cancelAnimationFrame(frame)
  },[searchHit?.key])
  useEffect(()=>{
    if(mobile)return
    // Keep the same world point centered as panels and browser size change.
    const el=canvas.current
    if(!el)return
    let previous={w:el.clientWidth,h:el.clientHeight}
    const observer=new ResizeObserver(()=>{
      const w=el.clientWidth,h=el.clientHeight
      if(w===previous.w&&h===previous.h)return
      const {x,y,zoom}=api.getViewport()
      api.setViewport({x:x+(w-previous.w)/2,y:y+(h-previous.h)/2,zoom})
      previous={w,h}
    })
    observer.observe(el)
    return ()=>observer.disconnect()
  },[mobile,api])
  const nodes:Card[]=m.nodes.map(n=>({
    id:n.id,type:'skill',position:position(n.id),ariaLabel:n.title,
    width,height,selected:n.id===resolved,
    data:{n,edit:edit&&!mobile,number:index.order.get(n.id),count:n.steps.length+(index.children.get(n.id)?.length??0),
      selected:n.id===resolved,loose:index.loose.has(n.id),marked:!!searchMatches?.includes(n.id)}
  }))
  const edges=m.edges.flatMap(e=>{
    const a=position(e.source), b=position(e.target)
    if(!a||!b)return []
    const hot=resolved===e.source||resolved===e.target
    const child=index.owner.get(e.target)?.id===e.source
    const vertical=b.y-a.y>height && Math.abs(a.x-b.x)<width
    const branch=child && vertical && !e.sourceHandle && !e.targetHandle
    const bridge=!e.sourceHandle&&!e.targetHandle&&Math.abs(a.y-b.y)<height&&(b.x<a.x||b.x-a.x>width*2)
    const stroke=hot?'var(--accent-ink)':'var(--muted)'
    return [{
      ...e, type:bridge?'bridge':branch?'branch':vertical&&!child&&b.y-a.y>235?'spine':'default',interactionWidth:22,
      sourceHandle:e.sourceHandle??(vertical?'branch':null),
      targetHandle:e.targetHandle??(vertical&&!branch?'leaf':null),
      style:{stroke,strokeWidth:hot?2.6:1.8,opacity:resolved&&!hot?.6:1},
      markerEnd:{type:MarkerType.ArrowClosed,color:stroke,width:16,height:16}
    }]
  })
  function join(c:Connection,old?:Edge){
    if(!edit)return
    const edges=connect(m,c,old?.id)
    if(edges)map({edges})
    else notify('Choose two different nodes and a new link · 900 links maximum')
  }
  function drop(id:string,at:XYPosition) {
    const point=vacant(at,[...points].filter(([key])=>key!==id).map(([,p])=>p))
    patch(id,mobile?{mobile:point}:{position:point})
    setDrag(undefined)
    studioEnd()
  }
  return <main className="studio" aria-label="Roadmap Studio">
    <CreativeToolbar left={left} right={right} focus={focus} fit={()=>fit()}
      toggleLeft={()=>{showLeft(!left);if(mobile)showRight(false)}}
      toggleRight={()=>{showRight(!right);if(mobile)showLeft(false)}}/>
    <div className="studio-body">
      {left&&<Outline index={index} focus={focus} close={()=>showLeft(false)}/>}
      <div className={'studio-canvas '+(edit?'editing':'')} ref={canvas}>
        <StudioGrid/>
        <ReactFlow<Card> nodes={nodes} edges={edges} nodeOrigin={[.5,.5]} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          style={{background:'transparent'}} minZoom={.004} maxZoom={2.4}
          onlyRenderVisibleElements={nodes.length>60}
          nodesDraggable={edit} nodesConnectable={edit} edgesReconnectable={edit}
          multiSelectionKeyCode={null} selectionKeyCode={null} deleteKeyCode={null}
          selectNodesOnDrag={false} zoomOnDoubleClick={false} onNodeClick={(_,n)=>focus(n.id)}
          onNodeDragStart={()=>studioEnd()} onNodeDragStop={(_,n)=>drop(n.id,n.position)}
          onNodesChange={changes=>{
            for(const c of changes) {
              if(c.type==='select'&&c.selected&&c.id!==resolved && document.activeElement?.matches('.react-flow__node:focus-visible'))focus(c.id)
              if(edit && c.type==='position'&&c.position){
                if(c.dragging)setDrag({id:c.id,pos:c.position})
                else if(c.dragging===undefined)drop(c.id,c.position)
              }
            }
          }}
          onConnect={c=>join(c)} onReconnect={(old,c)=>join(c,old)}
          onPaneClick={()=>set({selected:'',searchHit:undefined})}
          onEdgeClick={(event,e)=>{if(edit){event.stopPropagation();qAsk('edge',e.id)}}}
          proOptions={{hideAttribution:true}}>
          <ViewportPortal>{nodes.length>0&&<CatJumpOverlay positions={Object.fromEntries(nodes.map(n=>[n.id,n.position]))}/>}</ViewportPortal>
        </ReactFlow>
        <div className="studio-zoom">
          <button aria-label="Zoom out" onClick={()=>api.zoomOut({duration})}><Minus/></button><Scale/>
          <button aria-label="Zoom in" onClick={()=>api.zoomIn({duration})}><Plus/></button>
          <button title="Fit roadmap" aria-label="Fit roadmap" onClick={()=>fit()}><Maximize/></button>
          <button title="Focus selected or current node" aria-label="Focus node" onClick={()=>center(resolved||m.current)}><Scan/></button>
        </div>
      </div>
      {mobile&&(left||right)&&<button className="studio-scrim" aria-label="Dismiss panel" onClick={()=>{showLeft(false);showRight(false)}}/>}
      {right&&<div className="studio-panel">
        <div className="row"><h2>Inspector</h2><button aria-label="Close panel" onClick={()=>showRight(false)}><X/></button></div>
        <NodeInspector key={resolved??'summary'}/>
      </div>}
    </div>
  </main>
}
export function RoadmapCanvas() {return <ReactFlowProvider><Graph/></ReactFlowProvider>}
