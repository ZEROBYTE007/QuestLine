import type { Graph, MapSnapshot, PlayerAdapter, TaskCommand, Change } from './contracts'
import { isCompanion, type Companion } from '../data/companions'

export interface Identity {
  user_id: string
  handle: string
  display_name: string
  player_code: string
  cat_style: Record<string, unknown>
}

export interface CloudSession {
  profile: Identity
  preferences: {
    goal: number
    visibility: string
    timezone: string
    show_presence: boolean
    allow_invites: boolean
    settings: Record<string, unknown>
  }
  player: {
    playerId: string
    xp: number
    lifetimeXp: number
    coins: number
    daily: number
    level: number
    rank: string
    streak: number
    seasonNumber: number
    day: number
  } | null
  maps: { id: string; title: string; category: string; revision: number; role: string }[]
}

export interface Transport {
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>
  profileOnly(): Promise<CloudSession>
  signOut(): Promise<void>
}

export type CloudCommand = TaskCommand & { expectedVersion: number; requestId: string }

export class CloudAdapter implements PlayerAdapter {
  private closed = false
  private listeners = new Set<(change: Change) => void>()

  constructor(
    private readonly actor: string,
    private readonly api: Transport,
  ) {}

  get playerId() {
    return this.actor
  }

  close() {
    this.closed = true
    this.listeners.clear()
  }

  private ensureActive() {
    if (this.closed) throw Error('SIGN_IN_REQUIRED')
  }

  private async call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    this.ensureActive()
    // One bounded retry. Mutations keep the exact same receipt ID and payload.
    let result: unknown
    try {
      result = await this.api.rpc(name, args)
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'NETWORK') throw error
      this.ensureActive()
      result = await this.api.rpc(name, args)
    }
    this.ensureActive()
    return result as T
  }

  async bootstrap(): Promise<CloudSession> {
    let state: CloudSession
    try {
      state = await this.call<CloudSession>('bootstrap')
    } catch (error) {
      // B02-only projects can still sign in and read their profile. Never fall
      // back on denied access, network failures or a missing profile.
      if (!(error instanceof Error) || error.message !== 'PGRST202') throw error
      this.ensureActive()
      state = await this.api.profileOnly()
    }
    this.ensureActive()
    if (
      state?.profile?.user_id !== this.actor ||
      !state.preferences ||
      (state.player && state.player.playerId !== this.actor)
    )
      throw Error('FORBIDDEN')
    return state
  }

  async loadSession() {
    const { player } = await this.bootstrap()
    if (!player) throw Error('MIGRATIONS_REQUIRED')
    const { playerId, xp, lifetimeXp, coins } = player
    return { playerId, xp, lifetimeXp, coins }
  }

  async saveProfile(before: Identity, name: string, handle: string, requestId = crypto.randomUUID()) {
    if (before.user_id !== this.actor) throw Error('FORBIDDEN')
    await this.call('save_profile', {
      p_expected_handle: before.handle,
      p_expected_name: before.display_name,
      p_handle: handle.trim().replace(/^@/, '').toLowerCase(),
      p_name: name.trim(),
      p_request_id: requestId,
    })
    return this.bootstrap()
  }

  async equipCompanion(name: Companion, requestId = crypto.randomUUID()) {
    if (!isCompanion(name)) throw Error('UNKNOWN_ITEM')
    await this.call('purchase_item', { p_item_id: name, p_request_id: requestId })
    return this.bootstrap()
  }

  async fetchMap(mapId: string) {
    const snapshot = await this.call<MapSnapshot>('get_map', { p_map_id: mapId })
    if (
      snapshot?.graph?.id !== mapId ||
      snapshot.progress?.mapId !== mapId ||
      snapshot.progress.playerId !== this.actor
    )
      throw Error('FORBIDDEN')
    return snapshot
  }

  private async refresh(mapId: string, kind: Change['kind']) {
    const snapshot = await this.fetchMap(mapId)
    for (const listener of this.listeners) listener({ mapId, kind, revision: snapshot.graph.revision })
    return snapshot
  }

  async createMap(title: string, category: string, tasks: string[]) {
    const id = crypto.randomUUID()
    await this.call('create_map', {
      p_graph: {
        id, title, category, edges: [],
        nodes: tasks.map((title, i) => ({
          id: crypto.randomUUID(), title, kind: 'Quest', xp: 40, steps: [],
          position: { x: 80, y: 100 + i * 120 },
        })),
      },
      p_state: {},
      p_request_id: crypto.randomUUID(),
    })
    return this.fetchMap(id)
  }

  async saveGraph(graph: Graph, requestId = crypto.randomUUID()) {
    await this.call('save_graph', {
      p_map_id: graph.id,
      p_expected_revision: graph.revision,
      p_graph: graph,
      p_request_id: requestId,
    })
    return this.refresh(graph.id, 'graph')
  }

  private async transition(cmd: TaskCommand, done: boolean) {
    // Never use a fresh read to supply the version of an old click. In particular
    // this prevents an old tab from undoing a newer completion by accident.
    if (!Number.isSafeInteger(cmd.expectedVersion) || !cmd.requestId) throw Error('VERSION_REQUIRED')
    if (cmd.proof?.image) throw Error('IMAGE_PENDING')
    const proof =
      cmd.proof || cmd.proofLink
        ? { detail: cmd.proof?.detail ?? '', ...(cmd.proofLink ? { link: cmd.proofLink } : {}) }
        : null
    await this.call(done ? 'complete_task' : 'reopen_task', {
      p_map_id: cmd.mapId,
      p_task_id: cmd.taskId,
      p_expected_version: cmd.expectedVersion,
      ...(done ? { p_proof: proof } : {}),
      p_request_id: cmd.requestId,
    })
    return this.refresh(cmd.mapId, 'progress')
  }

  completeTask(cmd: TaskCommand) {
    return this.transition(cmd, true)
  }
  reopenTask(cmd: TaskCommand) {
    return this.transition(cmd, false)
  }

  async listFriends(): Promise<string[]> {
    this.ensureActive()
    throw Error('FRIENDS_NOT_ENABLED')
  }

  // Local invalidations only. Peer subscriptions belong to the B07 authorization boundary.
  subscribe(listener: (change: Change) => void) {
    this.ensureActive()
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async signOut() {
    this.close()
    await this.api.signOut()
  }
}
