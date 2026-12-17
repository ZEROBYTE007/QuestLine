import type { Proof, Roadmap, SkillNode } from '../types/game'

// A graph is content only. Node IDs double as task IDs for quests and bosses.
// Phase children earn XP, ordinary checklist items never do.
export type GraphNode = Pick<SkillNode,
  'id' | 'kind' | 'title' | 'position' | 'mobile' | 'xp' | 'prompt' | 'level' |
  'resource' | 'resources' | 'optional' | 'challenge' | 'proofType'> & {
  steps: { id: string; title: string }[]
}
export type Graph = Pick<Roadmap, 'id' | 'title' | 'level' | 'category' | 'hours' | 'days'> & {
  revision: number
  nodes: GraphNode[]
  edges: Pick<Roadmap['edges'][number], 'id' | 'source' | 'target' | 'sourceHandle' | 'targetHandle'>[]
}

export interface Award {
  xp: number
  day?: number
  season?: number
  key?: string
  from?: string
  checks?: boolean[]
}
export interface NodeProgress {
  id: string
  version?: number
  done: boolean
  award?: Award
  // Snapshot of pre-completion checks by item ID for an exact undo after reorder.
  before?: string[]
  notes?: string
  source?: SkillNode['source']
  due?: number
  unscheduled?: boolean
  steps: { id: string; checked: boolean; version?: number; award?: Award; due?: number }[]
}
export interface PlayerProgress {
  playerId: string
  mapId: string
  state: Pick<Roadmap, 'current' | 'paused' | 'start' | 'archivedAt' | 'vacant' | 'reference' | 'imported' | 'pdfName'>
  nodes: NodeProgress[]
}
export type MapSnapshot = { graph: Graph; progress: PlayerProgress }
export type TaskCommand = {
  mapId: string; taskId: string; revision: number; proof?: Proof
  // Cloud writes use the observed progress version independently of the graph revision.
  expectedVersion?: number; requestId?: string; proofLink?: string
}
export type Change = { mapId: string; revision: number; kind: 'graph' | 'progress' }

// Commands are bound to a session. No caller-supplied actor or XP amount.
export interface PlayerAdapter {
  loadSession(): Promise<{playerId: string; xp: number; lifetimeXp: number; coins: number}>
  fetchMap(mapId: string): Promise<MapSnapshot>
  saveGraph(graph: Graph): Promise<MapSnapshot>
  completeTask(command: TaskCommand): Promise<MapSnapshot>
  reopenTask(command: TaskCommand): Promise<MapSnapshot>
  listFriends(): Promise<string[]>
  subscribe(listener: (change: Change) => void): () => void
  signOut(): Promise<void>
}
