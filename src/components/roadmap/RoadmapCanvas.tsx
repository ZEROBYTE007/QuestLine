import {locked,requestTask,xpLabel} from '../../productivity/tasks'
import {Switcher} from '../../productivity/Maps'
import {Choice} from '../../productivity/Choice'
// Studio canvas for editing nodes and connections.
import {canEdit} from '../../world'
import {Options} from '../../V5'
import {studioEnd,qAsk} from '../../store/history'
import {
  ReactFlow,
  ReactFlowProvider,
  Handle,
  Position,
  ViewportPortal,
  addEdge,
  useReactFlow,
  MarkerType,
  type Node,
  type NodeProps,
  type XYPosition,
} from '@xyflow/react'
import { useEffect, useState } from 'react'
import {
  Check,
  Crown,
  Database,
  Layers,
  Cloud,
  CodeXml,
  Maximize,
  Minus,
  Plus,
  LockKeyhole,
  GitFork,
} from 'lucide-react'
import { useGame, active } from '../../store/useGameStore'
import type { SkillNode } from '../../types/game'
import { CatJumpOverlay } from '../cat/CatJumpOverlay'
import { CreativeToolbar } from './CreativeToolbar'
type Data = {
  n: SkillNode
  i: number
  mobile: boolean
  current: boolean
  edit: boolean
  selected: boolean
}
function PhaseNode({ i, n }: Data) {
  const Icon = [Layers, Database, CodeXml, Cloud][i % 4]
  return (
    <>
      <Icon size={24} />
      <small>Phase {i + 1}</small>
      <b>{n.title}</b>
      {n.done && <Check className="seal" />}
    </>
  )
}
function BossNode({ n }: Data) {
  return (
    <div className="hex">
      <Crown size={25} />
      <small>Boss</small>
      <b>{n.title}</b>
      {n.done ? <Check /> : <LockKeyhole size={16} />}
    </div>
  )
}
function QuestNode({ n, edit }: Data) {
  const { game } = useGame()
  return (
    <>
      <button
        disabled={edit||!!locked(active(game))} role="checkbox" aria-checked={n.done}
        aria-label={(n.done?'Reopen ':'Complete ') + n.title}
        className="tick nodrag"
        onClick={(e) => {
          e.stopPropagation()
          requestTask(active(game),n.id)
        }}
      >
        {n.done && <Check size={16} />}
      </button>
      <div>
        <b>{n.challenge?'Boss · ':''}{n.title}</b>
        <small>
          {edit ? n.xp+' base XP' : xpLabel(game, active(game), n)} ·{' '}
          {n.unscheduled ? 'Open' : n.due === 0 ? 'Today' : n.due + 'd'}
        </small>
      </div>
    </>
  )
}
function Tile({ data: d }: NodeProps<Node<Data>>) {
  const { n, edit, mobile } = d
  const { patch } = useGame()
  return (
    <div
      className={`tile ${n.kind} ${d.current ? 'current' : ''} ${n.done ? 'done' : ''} ${d.selected ? 'picked' : ''}`}
    >
      <Handle type="target" position={mobile ? Position.Top : Position.Left} />
      {n.kind === 'Phase' ? (
        <PhaseNode {...d} />
      ) : n.kind === 'Quest' ? (
        <QuestNode {...d} />
      ) : (
        <BossNode {...d} />
      )}
      {edit && d.selected && (
        <input
          className="inline-title nodrag"
          aria-label="Edit title"
          value={n.title}
          maxLength={mLimit(n)}
          onChange={(e) => patch(n.id, { title: e.target.value })}
        />
      )}
      <Handle
        type="source"
        position={mobile ? Position.Bottom : Position.Right}
      />
      <Handle
        type="source"
        id="branch"
        position={mobile ? Position.Right : Position.Bottom}
      />
      <Handle
        type="target"
        id="leaf"
        position={mobile ? Position.Left : Position.Top}
      />
    </div>
  )
}
function mLimit(n:SkillNode){return n.source?Math.max(n.title.length,500):90}
const nodeTypes = { skill: Tile }
function Graph({ mobile }: { mobile: boolean }) {
  const { game, page, selected, set, map,searchHit,searchMatches } = useGame(),
    m = active(game),
    edit = page === 'Studio' && canEdit(game)
  const { fitView, zoomIn, zoomOut, setCenter } = useReactFlow()
  const positions: Record<string, XYPosition> = {}
  const nodes = m.nodes.map((n, i) => {
    positions[n.id] = mobile
      ? (n.mobile ??
        (i < 5
          ? { x: 82, y: 150 + i * 200 }
          : i < 9
            ? { x: 270, y: 150 + (i - 5) * 200 }
            : { x: 150, y: 1150 + (i - 9) * 150 }))
      : n.position
    return {
      id: n.id,
      type: 'skill',
      className: (searchHit?.mapId===m.id&&searchHit.id===n.id)||searchMatches?.includes(n.id)?'found-node':'',
      position: positions[n.id],
      data: {
        n,
        i:n.kind==='Phase'?m.nodes.filter(p=>p.kind==='Phase').indexOf(n):i,
        mobile,
        current: m.current === n.id,
        edit,
        selected: selected === n.id,
      },
      ariaLabel: n.title,
    }
  })
  const edges = m.edges.map((e) => {
    const target = m.nodes.find((n) => n.id === e.target)!
    const branch = target.kind === 'Quest' && !e.sourceHandle
    const solid = target.done || m.current === target.id
    return {
      ...e,
      ...(branch ? { sourceHandle: 'branch', targetHandle: 'leaf' } : {}),
      style: {
        stroke: solid ? 'var(--ink)' : 'var(--muted)',
        strokeWidth: 2,
        strokeDasharray: solid ? '' : '6 5',
      },
      markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--color-charcoal)' },
    }
  })
  useEffect(()=>{
    if(!searchHit||searchHit.mapId!==m.id)return
    const pos=positions[searchHit.id]
    if(!pos)return
    const handle=requestAnimationFrame(()=>setCenter(pos.x,pos.y,{zoom:1.22,duration:game.profile.animations?270:0}))
    return()=>cancelAnimationFrame(handle)
  },[searchHit?.key])
  const fit = () =>
    m.imported && selected && positions[selected] ? setCenter(positions[selected].x, positions[selected].y,{zoom:.95}) : m.imported && m.nodes.length>8 ? setCenter(mobile?215:(m.nodes.find(n=>n.id===m.current)?.position.x??125)+184,mobile?340:303,{zoom:mobile?.68:.82}) : mobile
      ? setCenter(175, 365, { zoom: 0.87 })
      : fitView({ padding: 0.09, maxZoom: 1.45, duration: 200 })
  useEffect(() => {
    if(searchHit?.mapId===m.id&&positions[searchHit.id])return
    const timer = setTimeout(()=>{if(useGame.getState().searchHit?.mapId!==m.id)fit()}, 90)
    return () => clearTimeout(timer)
  }, [m.id, mobile, m.nodes.length, edit])
  return (
    <div className={'graph ' + (m.imported?'pdf-edit ':'') + (edit ? 'editing' : '')}>
      <ReactFlow
        className="light"
        style={{ background: 'transparent' }}
        nodes={nodes}
        edges={edges}
        nodeOrigin={[0.5, 0.5]}
        nodeTypes={nodeTypes}
        fitView={!mobile&&!m.imported}
        fitViewOptions={{ padding: 0.09, maxZoom: 1.45 }}
        minZoom={m.imported?.015:.22}
        nodesDraggable={edit}
        nodesConnectable={edit}
        deleteKeyCode={null}
        onNodeClick={(_, n) => {set({selected:n.id,searchHit:undefined});if(m.imported)setCenter(n.position.x,n.position.y,{zoom:1,duration:220})}}
        onNodesChange={(changes) => {
          for (const change of changes)
            if (edit && change.type === 'position' && change.position)
              useGame
                .getState()
                .patch(
                  change.id,
                  mobile
                    ? { mobile: change.position }
                    : { position: change.position },
                )
        }}
        onNodeDragStart={()=>studioEnd()} onNodeDragStop={(_, n) => {
          useGame
            .getState()
            .patch(
              n.id,
              mobile ? { mobile: n.position } : { position: n.position },
            )
          studioEnd()
        }}
        onConnect={(c) => {
          if (edit && c.source !== c.target) map({ edges: addEdge(c, m.edges) })
        }}
        onPaneClick={() => set({ selected: '',searchHit:undefined })}
        onEdgeClick={(event,edge)=>{if(edit){event.stopPropagation();qAsk('edge',edge.id)}}}
        proOptions={{ hideAttribution: true }}
      >
        <ViewportPortal>
          <CatJumpOverlay positions={positions} />
        </ViewportPortal>
      </ReactFlow>
      <div className="tools box">
        {m.imported&&m.nodes.length>8&&<Choice aria-label="Go to phase" className="pdf-jump" value="" onChange={e=>{const id=e.target.value;set({selected:id,searchHit:undefined});setCenter(positions[id].x,positions[id].y+110,{zoom:.91,duration:220})}}><option value="" disabled>Go to phase</option>{m.nodes.filter(n=>n.kind!=='Quest').map((n,i)=><option value={n.id} key={n.id}>{i+1}. {n.title}</option>)}</Choice>}
        <button aria-label="Zoom out" onClick={() => zoomOut()}>
          <Minus />
        </button>
        <button aria-label="Zoom in" onClick={() => zoomIn()}>
          <Plus />
        </button>
        <button
          aria-label="Fit roadmap"
          onClick={() => {set({ searchHit: undefined }); fitView({ padding: 0.12, duration: 300 })}}
        >
          <Maximize />
        </button>
        <i />
        {edit ? (
          <CreativeToolbar />
        ) : page==='Map'?<button onClick={()=>set({page:'Studio',selected:''})}>Edit in Studio</button>: (
          <button onClick={() => set({ dialog:'options',player:'' })}>
            <GitFork />
            Duplicate to edit
          </button>
        )}
      </div>
    </div>
  )
}
export function RoadmapCanvas() {
  const { game, save, set, page } = useGame(),
    m = active(game)
  const [mobile, change] = useState(innerWidth < 768)
  useEffect(() => {
    const resize = () => change(innerWidth < 768)
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [])
  return (
    <section className="workspace">
      <div className="map-title">
        <button className="mobileLobby" onClick={()=>set({dialog:'lobby',player:''})}>Play mode</button>
        <small>
          {page === 'Studio' ? 'Creative Space' : `${m.days}-Day Questline`}
        </small>
        <h1>{m.title}</h1>
        <Switcher/><Options/>
      </div>
      <ReactFlowProvider key={m.id + mobile}>
        <Graph mobile={mobile} />
      </ReactFlowProvider>
    </section>
  )
}
