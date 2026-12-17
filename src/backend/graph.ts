import { tasks } from '../components/map/tasks'
import { createId } from '../lib/id'
import type { Roadmap } from '../types/game'
import type { Award, Graph, MapSnapshot, PlayerProgress } from './contracts'
import { stepIdsFor, validateIdentities, type LocalNode } from './steps'

export type IdentifiedMap = Omit<Roadmap, 'nodes'> & { nodes: (LocalNode & {stepIds: string[]})[] }

// Allocate once when crossing from V5.8. Persist the returned map or its graph.
// Keeping allocation outside splitMap makes the split deterministic.
export function identifySteps(map: Roadmap, allocate: () => string = createId): IdentifiedMap {
  const nodes = map.nodes.map(n => ({...n, stepIds:stepIdsFor(n,allocate)}))
  const identified = {...map, nodes}
  validateIdentities(identified)
  return identified
}

export function splitMap(map: IdentifiedMap, playerId: string, revision = map.graphRevision ?? 0): MapSnapshot {
  const { id, title, category, level, hours, days, current, paused, start, archivedAt,
    vacant, reference, imported, pdfName } = map
  // Explicit allowlist: a new local field must never be shared automatically.
  const graph: Graph = {
    id, title, category, level, hours, days, revision,
    edges: map.edges.map(({id, source, target, sourceHandle, targetHandle}) =>
      ({id, source, target, sourceHandle, targetHandle})),
    nodes: map.nodes.map(n => {
      const { id, kind, title, position, mobile, xp, prompt, level, resource, resources,
        optional, challenge, proofType } = n
      return { id, kind, title, position, mobile, xp, prompt, level, resource, resources,
        optional, challenge, proofType, steps: n.steps.map((title,i) => ({id:n.stepIds[i], title})) }
    }),
  }
  const progress: PlayerProgress = {
    playerId, mapId: id, state: {current, paused, start, archivedAt, vacant, reference, imported, pdfName},
    nodes: map.nodes.map(n => {
      const {id, done, due, unscheduled, source, notes} = n
      const {checks, ...credit} = n.award ?? {}
      return {
        id, done, due, unscheduled, source, notes,
        award: n.award ? credit as Award : undefined,
        before: checks && n.stepIds.filter((_,i) => checks[i]),
        steps: n.stepIds.map((stepId,i) => ({
          id:stepId, checked:!!n.checked[i], due:n.stepDue?.[i], award:n.parts?.[id + ':' + i],
        })),
      }
    }),
  }
  return structuredClone({graph, progress})
}

export function emptyProgress(graph: Graph, playerId: string): PlayerProgress {
  const first = graph.nodes.find(n => n.kind !== 'Quest') ?? graph.nodes[0]
  return {playerId, mapId:graph.id, state:{current:first?.id ?? ''}, nodes:[]}
}

// Translate stable IDs back to the positional keys consumed by V5.8.
export function joinMap(graph: Graph, progress: PlayerProgress): IdentifiedMap {
  if (progress.mapId !== graph.id) throw Error('WRONG_MAP')
  const byId = new Map(progress.nodes.map(n => [n.id, n]))
  const nodes = graph.nodes.map(n => {
    const p = byId.get(n.id)
    const items = new Map(p?.steps.map(s => [s.id,s]))
    const before = new Set(p?.before)
    const parts: Record<string, Award> = {}
    const stepDue: Record<number, number> = {}
    const checked = n.steps.map(({id},i) => {
      const item = items.get(id)
      if (item?.award) parts[n.id + ':' + i] = item.award
      if (item?.due != null) stepDue[i] = item.due
      return item?.checked ?? false
    })
    return {
      ...n, checked, done:p?.done ?? false, notes:p?.notes, source:p?.source,
      due:p?.due ?? 0, unscheduled:p ? p.unscheduled : true,
      steps:n.steps.map(s => s.title), stepIds:n.steps.map(s => s.id),
      ...(Object.keys(parts).length ? {parts} : {}),
      ...(Object.keys(stepDue).length ? {stepDue} : {}),
      ...(p?.award ? {award:{...p.award, checks:p.before && n.steps.map(s => before.has(s.id))}} : {}),
    }
  })
  const {revision, ...content} = graph
  const current = nodes.some(n => n.id === progress.state.current)
    ? progress.state.current : emptyProgress(graph, progress.playerId).state.current
  const map = identifySteps(structuredClone({
    ...content, ...progress.state, current, nodes, ...(revision ? {graphRevision:revision} : {}),
  }))
  for (const phase of map.nodes) {
    if (phase.kind !== 'Phase') continue
    // V5.8's tasks() treats a finished phase as checking every step.
    phase.done = false
    const list = tasks(map,phase)
    phase.done = list.some(t => t.done) && list.every(t => t.done || t.optional)
  }
  return map
}

export function localTaskId(map: IdentifiedMap, taskId: string) {
  for (const node of map.nodes) {
    if (node.kind !== 'Phase') {
      if (node.id === taskId) return taskId
      continue
    }
    const i = node.stepIds.indexOf(taskId)
    if (i >= 0) return node.id + ':' + i
  }
  throw Error('UNKNOWN_TASK')
}
