import type { SocialUpdate, SocialViewState } from './social'
import type { Graph, MapSnapshot, PlayerAdapter, TaskCommand, Change } from './contracts'
import { isCompanion, type Companion } from '../data/companions'

export type UsernameCheck = {
  status: 'invalid' | 'available' | 'own' | 'taken' | 'reserved'
  suggestions: string[]
}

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

export type Continuity = { revision:number; savedAt?:string; receipts:string[]; snapshot?:string }
export type SaveReply = { revision:number; savedAt:string; conflict?:boolean }

export type FriendSnapshot = {
  requests: boolean
  shareXp: boolean
  people: {
    name: string; handle: string; code: string
    state: 'friends' | 'received' | 'sent' | 'blocked'
    xp: number | null
  }[]
  maps: {
    id: string; title: string; handle: string; code: string
    outgoing: boolean; joined: boolean
  }[]
}

export interface Transport {
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>
  profileOnly(): Promise<CloudSession>
  signOut(): Promise<void>
}

export type CloudCommand = TaskCommand & { expectedVersion: number; requestId: string }

export type AccessState = 'pending' | 'approved' | 'rejected' | 'revoked' | 'suspended'
export type Member = {
  id: string; email: string; name: string | null; handle: string | null
  state: AccessState; version: string; admin: boolean; joined: string; seen: string | null
}
export type Dashboard = {
  open: boolean; total: number; pending: number; active: number; newUsers: number
  matches: number; users: Member[]
}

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

  continuity(load = false) {
    return this.call<Continuity>('read_continuity', {p_load:load})
  }
  saveContinuity(revision:number, snapshot:string, operation:string) {
    return this.call<SaveReply>('save_continuity', {p_expected:revision,p_snapshot:snapshot,p_operation:operation})
  }
  markNotices(ids:string[]) {
    return this.call<string[]>('read_notices',{p_ids:ids.slice(0,128)})
  }
  access() {
    return this.call<{state: AccessState; admin: boolean}>('player_access')
  }
  dashboard(search: string, filter: string, page: number) {
    return this.call<Dashboard>('admin_dashboard', {p_search: search, p_filter: filter, p_page: page})
  }
  decide(action: string, target: string, version: string) {
    return this.call<boolean>('admin_change', {p_action: action, p_target: target, p_version: version})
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

  checkUsername(handle:string) {
    return this.call<UsernameCheck>('username_availability',{p_handle:handle})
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

  socialWrite(action:string, data:Record<string,unknown>) {
    return this.call<boolean>('social_write',{p_action:action,p_data:data})
  }
  socialPhoto(id:string) {
    return this.call<string|null>('social_photo',{p_id:id})
  }
  friendUpdates(seen: string, social?:{version:string;view:SocialViewState & {open:boolean}}) {
    return this.call<SocialUpdate & {stamp:string; identity?:Pick<Identity,'handle'|'display_name'>;
      board?:FriendSnapshot & {sharing:boolean; cards:Record<string,unknown>}}>(social?'social_updates':'friend_updates',social?{p_seen:seen,p_social:social.version,p_view:social.view}:{p_seen:seen})
  }

  friendLink(token:string, issue:boolean) {
    return this.call<{handle?:string;already?:boolean}>('friend_link',{
      p_token:token, p_issue:issue, p_request_id:crypto.randomUUID(),
    })
  }

  raceBoard() {
    return this.call<FriendSnapshot & {sharing:boolean; cards:Record<string,unknown>}>('race_board')
  }

  publishRace(mode:'start'|'sync'|'stop', source:string, card:unknown, tracks:unknown) {
    return this.call<boolean>('race_publish', {p_mode:mode,p_source:source,p_card:card,p_tracks:tracks})
  }

  async shareGraph(graph: Graph) {
    await this.call('create_map', {p_graph:graph, p_state:{}, p_request_id:crypto.randomUUID()})
  }

  friends() {
    return this.call<FriendSnapshot>('friend_list')
  }

  friendAction(action: string, target = '', map: string | null = null, requestId = crypto.randomUUID()) {
    return this.call<{ok: true}>('friend_action', {
      p_action: action, p_target: target, p_map: map, p_request_id: requestId,
    })
  }

  async listFriends(): Promise<string[]> {
    return (await this.friends()).people.filter(person => person.state === 'friends').map(person => person.code)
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
