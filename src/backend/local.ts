import type { Change, Graph, MapSnapshot, PlayerAdapter, PlayerProgress, TaskCommand } from './contracts'
import { emptyProgress, identifySteps, joinMap, localTaskId, splitMap } from './graph'
import { day } from '../data/mockData'
import { taskById } from '../components/map/tasks'
import { transitionTask } from '../store/progress'
import { rollToDay } from '../store/season'
import { canEdit } from '../world'
import type { Game } from '../types/game'

export interface Account {
  game: Omit<Game, 'maps'>
  progress: PlayerProgress[]
}

// Focus timers and history also reference playable steps. Translate only at
// serialization boundaries so a reorder cannot silently retarget a session.
function translateFocus(game: Account['game'], graphs: Graph[], toLocal: boolean) {
  const copy = structuredClone(game)
  if (!copy.focus?.target && !copy.focusLog?.length) return copy
  const lookup = new Map<string, Map<string,string>>()
  for (const graph of graphs) {
    const ids = new Map<string,string>()
    for (const node of graph.nodes) {
      if (node.kind !== 'Phase') continue
      node.steps.forEach((step,i) => {
        const local = node.id + ':' + i
        if (toLocal) ids.set(step.id,local)
        else ids.set(local,step.id)
      })
    }
    lookup.set(graph.id,ids)
  }
  for (const session of [copy.focus, ...(copy.focusLog ?? [])]) {
    if (!session?.target) continue
    const {mapId,id} = session.target
    const translated = lookup.get(mapId)?.get(id)
    if (translated) session.target = {mapId,id:translated}
  }
  return copy
}

export function splitGame(game: Game, playerId: string) {
  const {maps, ...rest} = game
  if (new Set(maps.map(m => m.id)).size !== maps.length) throw Error('DUPLICATE_MAP')
  const snapshots = maps.map(map => splitMap(identifySteps(map), playerId))
  const graphs = snapshots.map(s => s.graph)
  return {
    graphs,
    account: {game: translateFocus(rest,graphs,false), progress: snapshots.map(s => s.progress)},
  }
}

export function restoreGame(graphs: Graph[], account: Account): Game {
  const maps = account.progress.map(p => {
    const graph = graphs.find(g => g.id === p.mapId)
    if (!graph) throw Error('UNKNOWN_MAP')
    return joinMap(graph,p)
  })
  return {...translateFocus(account.game,graphs,true), maps}
}

export interface Repository {
  graphs: Graph[]
  account: Account
  canEdit: (mapId: string) => boolean
  changes: Set<(change: Change) => void>
}

// Validate at the write boundary before publishing a new revision. Re-project
// the graph so extra fields from an untyped client cannot become shared data.
function nextGraph(current: Graph, draft: Graph): Graph {
  if (draft.revision !== current.revision) throw Error('STALE_VERSION')
  const ids = new Set(draft.nodes.map(n => n.id))
  if (!ids.size || ids.size !== draft.nodes.length || ids.size > 300 || draft.edges.length > 900)
    throw Error('INVALID_GRAPH')
  const edges = new Set<string>()
  for (const e of draft.edges) {
    const key = JSON.stringify([e.source, e.target])
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target || edges.has(key))
      throw Error('INVALID_EDGE')
    edges.add(key)
  }
  const owner = new Map(current.nodes.flatMap(n => [
    [n.id, n.kind] as const, ...n.steps.map(s => [s.id, 'step:' + n.id] as const),
  ]))
  for (const n of draft.nodes) {
    if (!n.id || !['Phase','Quest','Boss'].includes(n.kind) ||
        !Number.isInteger(n.xp) || n.xp < 0 || n.xp > 500) throw Error('INVALID_NODE')
    if ((owner.has(n.id) && owner.get(n.id) !== n.kind) ||
        n.steps.some(s => owner.has(s.id) && owner.get(s.id) !== 'step:' + n.id))
      throw Error('IDENTITY_CHANGED')
  }
  const clean = joinMap(draft,emptyProgress(draft,''))
  return splitMap(clean,'',current.revision + 1).graph
}

export function bindAdapter(repo: Repository, playerId: string): PlayerAdapter {
  const {account, graphs} = repo
  let signedIn = true
  const listeners = new Set<(change: Change) => void>()
  function active() {
    if (!signedIn) throw Error('SIGN_IN_REQUIRED')
  }
  function read(mapId: string): MapSnapshot {
    active()
    const graph = graphs.find(g => g.id === mapId)
    const progress = account.progress.find(p => p.mapId === mapId && p.playerId === playerId)
    if (!graph || !progress) throw Error('UNKNOWN_MAP')
    return {graph,progress}
  }
  function emit(graph: Graph, kind: Change['kind']) {
    for (const listener of repo.changes) listener({mapId:graph.id,revision:graph.revision,kind})
  }
  function view(mapId: string) {
    const {graph,progress} = read(mapId)
    // Align the viewer's private items to the current shared order.
    return splitMap(joinMap(graph,progress),playerId)
  }
  function task(cmd: TaskCommand, done: boolean) {
    const {graph} = read(cmd.mapId)
    if (graph.revision !== cmd.revision) throw Error('STALE_VERSION')
    const g = rollToDay(restoreGame(graphs,account),day())
    const map = identifySteps(g.maps.find(m => m.id === cmd.mapId)!)
    if (map.archivedAt || map.vacant || map.paused ||
        (map.start && new Date(map.start + 'T00:00:00') > new Date())) throw Error('MAP_LOCKED')
    const id = localTaskId(map,cmd.taskId)
    const target = taskById(map,id)
    if (!target || target.kind === 'Phase') throw Error('UNKNOWN_TASK')
    if (target.done === done) return view(cmd.mapId)
    const result = transitionTask(g,id,cmd.proof,undefined,cmd.mapId)
    if (!result?.game) throw Error('PROOF_REQUIRED')
    // Only commit player state. A completion cannot replace shared content.
    const updated = splitGame(result.game,playerId).account
    account.game = updated.game
    account.progress = updated.progress
    emit(graph,'progress')
    return view(cmd.mapId)
  }
  return {
    async loadSession() {
      active()
      const {xp, lifetimeXp, profile} = account.game
      return {playerId,xp,lifetimeXp,coins:profile.coins}
    },
    async fetchMap(id) { return view(id) },
    async saveGraph(draft) {
      const {graph,progress} = read(draft.id)
      if (!repo.canEdit(graph.id)) throw Error('FORBIDDEN')
      const next = nextGraph(graph,draft)
      const snapshot = splitMap(joinMap(next,progress), playerId, next.revision)
      graphs[graphs.indexOf(graph)] = next
      emit(next,'graph')
      return snapshot
    },
    async completeTask(cmd) { return task(cmd,true) },
    async reopenTask(cmd) { return task(cmd,false) },
    async listFriends() { active(); return [...account.game.friends] },
    subscribe(listener) {
      active()
      const wrapped = (event: Change) => {
        if (signedIn && account.progress.some(p => p.mapId === event.mapId)) listener(event)
      }
      listeners.add(wrapped)
      repo.changes.add(wrapped)
      return () => {listeners.delete(wrapped); repo.changes.delete(wrapped)}
    },
    async signOut() {
      signedIn = false
      for (const listener of listeners) repo.changes.delete(listener)
      listeners.clear()
    },
  }
}

// One local session with explicit export to the existing V5.8 save writer.
// No network, schema switch or implicit writes to browser storage.
export function localAdapter(game: Game) {
  const id = game.profile.id
  const state = splitGame(game,id)
  const adapter = bindAdapter({
    ...state, changes:new Set(),
    canEdit: mapId => {
      const squad = state.account.game.teams?.[mapId] ?? state.account.game.squad
      return canEdit({squad})
    },
  },id)
  return {adapter, exportGame: async () => {
    await adapter.loadSession()
    return restoreGame(state.graphs,state.account)
  }}
}
