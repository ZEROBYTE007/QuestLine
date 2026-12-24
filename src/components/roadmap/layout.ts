import type { XYPosition, Edge } from '@xyflow/react'
import type { Roadmap, SkillNode, Kind } from '../../types/game'
import { node } from '../../data/mockData'
import { createId } from '../../lib/id'

export const width = 188, height = 92
const pitch = 136, column = 260

// The playable map assigns a quest to its first incoming phase in map order.
export function indexMap(m: Roadmap) {
  const byId = new Map(m.nodes.map(n => [n.id, n]))
  const phases = m.nodes.filter(n => n.kind === 'Phase')
  const order = new Map(phases.map((n,i) => [n.id,i]))
  const owner = new Map<string,SkillNode>()
  const children = new Map(phases.map(n => [n.id, [] as SkillNode[]]))
  const adjacent = new Map(m.nodes.map(n => [n.id, [] as string[]]))
  for (const {source,target} of m.edges) {
    const a = byId.get(source), b = byId.get(target)
    if (!a || !b) continue
    adjacent.get(source)!.push(target)
    adjacent.get(target)!.push(source)
    const existing = owner.get(target)
    if (a.kind === 'Phase' && b.kind === 'Quest' &&
      (!existing || order.get(source)! < order.get(existing.id)!)) owner.set(target, a)
  }
  const loose = new Set<string>()
  const seen = new Set<string>()
  if (phases.length) seen.add(phases[0].id)
  for (const id of seen) for (const next of adjacent.get(id)!) seen.add(next)
  for (const n of m.nodes) {
    const p = owner.get(n.id)
    if (p) children.get(p.id)!.push(n)
    if (!seen.has(n.id) || (n.kind === 'Quest' && !p)) loose.add(n.id)
  }
  return { byId, phases, order, owner, children, loose }
}
export function vacant(at: XYPosition, others: XYPosition[]) {
  let y = at.y
  for (;;) {
    const hit = others.find(p => Math.abs(p.x-at.x) < width + 14 && Math.abs(p.y-y) < height + 16)
    if (!hit) return y === at.y ? at : { x: at.x, y }
    y = hit.y + pitch
  }
}

// No mutation on mount. Resolve legacy collisions in the view, and only write
// a position on an explicit move or layout operation.
export function positionsFor(m: Roadmap, mobile: boolean, arrange = false) {
  const { children, owner } = indexMap(m)
  const points = new Map<string,XYPosition>()
  const occupied: XYPosition[] = []
  const put = (n:SkillNode, base:XYPosition) => {
    const saved = mobile ? n.mobile : n.position
    const at = vacant(!arrange && saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : base, occupied)
    occupied.push(at)
    points.set(n.id,at)
  }
  let x = 150, y = 164
  const roots = m.nodes.filter(n => n.kind !== 'Quest' || !owner.has(n.id))
  for (const n of roots) {
    const group = children.get(n.id) ?? []
    put(n, {x,y})
    group.forEach((q,i) => put(q,{x:x+36, y:y+(i+1)*pitch+12}))
    // Reserve the space above each phase for the companion and name.
    if (mobile) y += (group.length+1)*pitch+110
    else x += column
  }
  return points
}
export function arrangeMap(m:Roadmap) {
  const desktop = positionsFor(m,false,true), mobile = positionsFor(m,true,true)
  return m.nodes.map(n => ({...n,position:desktop.get(n.id)!,mobile:mobile.get(n.id)!}))
}
function under(m:Roadmap, parent:SkillNode, child:boolean, mobile:boolean, ignore?:string) {
  const points = positionsFor(m,mobile)
  const pos = points.get(parent.id)!
  if (ignore) points.delete(ignore)
  return vacant({ x:pos.x + (child ? 36 : mobile ? 0 : column),
    y:pos.y + (child || mobile ? pitch+12 : 0) }, [...points.values()])
}
export function createNode(m:Roadmap, kind: Kind, selected:string) {
  const {byId,phases,owner} = indexMap(m)
  const selectedNode = byId.get(selected)
  const anchor = kind === 'Quest'
    ? (selectedNode?.kind === 'Phase' ? selectedNode : owner.get(selected) ??
      phases.find(p=>p.id===m.current) ?? phases.at(-1))
    : (selectedNode?.kind === 'Quest' ? owner.get(selected) : selectedNode) ??
       m.nodes.filter(n=>n.kind!=='Quest').at(-1)
  const n = node(kind,'New '+kind,150,164,0,kind==='Boss'?500:kind==='Phase'?0:40)
  n.prompt = ''
  n.steps = []
  n.checked = []
  n.unscheduled = true
  const edges = [...m.edges]
  if (anchor && edges.length < 900) {
    n.position = under(m,anchor,kind==='Quest',false)
    n.mobile = under(m,anchor,kind==='Quest',true)
    edges.push({id:createId(),source:anchor.id,target:n.id})
  } else n.position = vacant(n.position, [...positionsFor(m,false).values()])
  return {n,nodes:[...m.nodes,n],edges}
}

export function moveQuest(m:Roadmap, q:SkillNode, phase:SkillNode) {
  const ids = new Set(m.nodes.filter(n=>n.kind==='Phase').map(n=>n.id))
  const edges = m.edges.filter(e=>e.target!==q.id || !ids.has(e.source))
  if (q.kind!=='Quest' || !ids.has(phase.id) || edges.length>=900) return
  return {
    edges:[...edges,{id:createId(),source:phase.id,target:q.id}],
    nodes:m.nodes.map(n=>n!==q?n:{...n,position:under(m,phase,true,false,q.id),mobile:under(m,phase,true,true,q.id)})
  }
}
export function connect(m:Roadmap, edge:Pick<Edge,'source'|'target'|'sourceHandle'|'targetHandle'>, replace?:string) {
  const edges=m.edges.filter(e=>e.id!==replace)
  if (edge.source===edge.target || edges.length>=900 ||
    ![edge.source,edge.target].every(id=>m.nodes.some(n=>n.id===id)) ||
    edges.some(e=>e.source===edge.source && e.target===edge.target)) return
  return [...edges,{...edge,id:replace??createId()}]
}
