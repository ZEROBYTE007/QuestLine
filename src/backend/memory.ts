// Test-only backend. Keep the fixture controller out of the browser entry point.
// A session receives only the PlayerAdapter bound to its own account.
import type { Change, Graph, PlayerAdapter } from './contracts'
import type { Account } from './local'
import { bindAdapter, splitGame } from './local'
import { emptyProgress, joinMap } from './graph'
import { personalGame } from '../store/migration'
import { newProfile } from '../store/profile'
import type { Game } from '../types/game'

export interface MemoryState {
  owner: string
  graphs: Graph[]
  players: [string, Account][]
}

export function createFixture(owner: string, game: Game): MemoryState {
  const {graphs,account} = splitGame(game,owner)
  if (graphs.length !== 1) throw Error('EXPECTED_ONE_SHARED_MAP')
  return {owner,graphs,players:[[owner,account]]}
}

export function memoryBackend(saved: MemoryState) {
  const {owner,graphs,players} = structuredClone(saved)
  const accounts = new Map(players)
  const changes = new Set<(event: Change) => void>()
  return {
    addMember(id: string) {
      if (!id || accounts.has(id)) throw Error('DUPLICATE_MEMBER')
      const map = joinMap(graphs[0],emptyProgress(graphs[0],id))
      const player = personalGame({...newProfile(),id},map)
      accounts.set(id,splitGame(player,id).account)
    },
    connect(id: string): PlayerAdapter {
      const account = accounts.get(id)
      if (!account) throw Error('FORBIDDEN')
      return bindAdapter({graphs,account,changes,canEdit:() => id === owner},id)
    },
    snapshot(): MemoryState {
      return structuredClone({owner,graphs,players:[...accounts.entries()]})
    },
  }
}
