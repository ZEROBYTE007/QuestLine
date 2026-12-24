import { validateChallenges } from '../productivity/challenges'
import type { Game, Roadmap } from '../types/game'
import { validateIdentities } from '../backend/steps'
import { createId } from '../lib/id'
import { day, initial } from '../data/mockData'
import { companionFor } from '../data/companions'
import { cleanChats } from '../data/social'
import { start, team } from '../world'
import { upgrade } from './progress'
import { newProfile } from './profile'
import { newProgression, readProgression } from './season'

export const saveVersion = '5.8'
export const saveKey = 'questline.v' + saveVersion
export const demoKey = saveKey + '.demo'
const versions = [saveKey, 'questline.v5.7', 'questline.v5.6', 'questline.v5.5', 'questline.v5.4', 'questline.v5.3', 'questline.v5.2', 'questline.v5.1', 'questline.v5', 'questline.v2']

export function freshGame(demo = false): Game {
  if (!demo) {
    const profile = newProfile()
    profile.catName = profile.outfit.coat
    return personalGame(profile, {
      id: createId(), title: 'No roadmap', vacant: true, category: 'Tech',
      days: 90, hours: 5, level: 'Beginner', nodes: [], edges: [], current: '',
    })
  }
  const game = start(upgrade(initial()))
  const solo = team()
  return { ...game, demo, version: saveVersion, squad: solo, teams: { [game.maps[0].id]: solo } }
}

// Create the personal save only when the player has chosen an actual roadmap.
export function personalGame(profile: Game['profile'], map: Roadmap): Game {
  const solo = team()
  return start(upgrade({
    ...newProgression(), version: saveVersion, personal: true, demo: false,
    profile: {
      ...newProfile(), id: profile.id, linked: !!profile.linked, name: profile.name, username: profile.username,
      catName: profile.catName, catStyle: profile.catStyle, outfit: { ...profile.outfit, coat: companionFor(profile.outfit.coat) }, theme: profile.theme,
      accent: profile.accent, goal: profile.goal, tourDone: false,
    },
    maps: [map], active: 0, squad: solo, teams: { [map.id]: solo },
    day: 1, lastDay: day(), xp: 0, daily: 0, streak: 0, idleDays: 0, sprint: false,
    stats: { Tech: 0, Fitness: 0, Academics: 0, Creative: 0 }, activityDays: {},
    friends: [], requests: [], sent: [], invites: [], applied: [], blocked: [],
    proofs: [], templates: [], reports: [], log: [], chatLog: {}, messages: {},
    privacy: 'Private', allowInvites: true, hideCats: false,
    social: { posts: [], threads: [], interactions: {}, since: Date.now(), active: 'Notes' },
  }))
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Missing fields get defaults. Invalid structures must go through recovery instead
// of silently discarding a map, a chat history or a player's progress.
export function migrate(value: unknown): Game {
  if (!record(value) || !Array.isArray(value.maps) || !value.maps.length)
    throw Error('Missing roadmaps')
  const saved = value as unknown as Game
  if (saved.version && Number(saved.version) > Number(saveVersion)) throw Error('Newer save version')
  if (saved.challenges !== undefined) validateChallenges(saved.challenges)
  if (saved.profile != null && !record(saved.profile)) throw Error('Invalid profile')
  const defaults = saved.demo && !saved.personal ? initial() : freshGame()
  const catStyle: Game['profile']['catStyle'] = saved.profile?.catStyle === '2D' ? '2D' : '3D'
  const game = {
    ...defaults, ...saved, version: saveVersion,
    // A missing team on a legacy save belongs to its own map, never the placeholder.
    teams: saved.teams,
    profile: {
      ...defaults.profile, ...saved.profile,
      accent: saved.profile?.accent === 'Blue' ? 'Black' : saved.profile?.accent ?? defaults.profile.accent,
      catStyle,
      outfit: { ...defaults.profile.outfit, ...saved.profile?.outfit, coat: companionFor(saved.profile?.outfit?.coat) },
    },
    stats: { ...defaults.stats, ...saved.stats },
    proofs: saved.proofs ?? [],
    chatLog: saved.chatLog ?? {},
    messages: saved.messages ?? {},
    active: saved.active ?? 0,
    templates: value.templates ?? [], reports: value.reports ?? [], log: value.log ?? [],
  }
  if (![game.day, game.lastDay, game.streak, game.daily, game.xp, game.idleDays, game.profile.coins].every(Number.isFinite))
    throw Error('Invalid progress')
  if (!Number.isInteger(game.active) || !game.maps[game.active]) throw Error('Missing active roadmap')
  for (const map of game.maps) {
    if (!map?.id || typeof map.title !== 'string' || !Array.isArray(map.nodes) || !Array.isArray(map.edges)) throw Error('Invalid roadmap')
    for (const node of map.nodes) {
      if (!node?.id || typeof node.title !== 'string' || !record(node.position)) throw Error('Invalid node')
      if (node.notes!=null && typeof node.notes!=='string' ||
          node.resources!=null && (!Array.isArray(node.resources)||node.resources.some(s=>typeof s!=='string')) ||
          node.proofType!=null && !['any','link','image','text'].includes(node.proofType))
        throw Error('Invalid node details')
      node.steps ??= []
      node.checked ??= node.steps.map(() => false)
      if (!Array.isArray(node.steps) || !Array.isArray(node.checked)) throw Error('Invalid checklist')
    }
    if (map.graphRevision !== undefined || map.nodes.some(n => n.stepIds !== undefined))
      validateIdentities(map)
    if (map.edges.some(edge => !edge || typeof edge.source !== 'string' || typeof edge.target !== 'string'))
      throw Error('Invalid roadmap connection')
    map.current ??= map.nodes[0]?.id ?? ''
  }
  const profile = game.profile
  const lists = [game.proofs, game.friends, game.blocked, game.requests, game.invites, game.sent,
    game.applied, game.templates, game.reports, game.log, profile.badges, profile.owned,
    profile.messageRequests, profile.approved]
  if (game.social) {
    lists.push(game.social.threads, game.social.posts)
    game.social.interactions ??= {}
    for (const thread of game.social.threads) lists.push(thread.items)
  }
  if (!lists.every(Array.isArray)) throw Error('Invalid saved list')
  if (game.social) {
    const { threads, chatLog } = cleanChats(game.social.threads, game.chatLog)
    game.social = { ...game.social, threads }
    game.chatLog = chatLog
  }
  if ([...game.proofs, ...(game.social?.posts ?? [])].some(post => !post || (post.image != null && typeof post.image !== 'string')))
    throw Error('Invalid proof')
  if (value.teams != null && !record(value.teams)) throw Error('Invalid teams')
  const progression = readProgression(saved.version === saveVersion || saved.version === '5.7' ? saved : { ...game, version: saved.version })
  if (!Number.isSafeInteger(profile.goalDays) || profile.goalDays < 0 ||
      !Number.isSafeInteger(profile.coins) || profile.coins < 0 ||
      !Array.isArray(profile.wallet) || profile.wallet.some((v) => !v || typeof v.label !== 'string'
        || !Number.isInteger(v.day) || !Number.isInteger(v.amount))) throw Error('Invalid gold balance')
  const upgraded=upgrade({ ...game, ...progression })
  // A current save already has its active team and inbox. Starting a new
  // session can filter out a previous group conversation on Solo maps.
  if ((saved.version==='5.7'||saved.version===saveVersion) && saved.social &&
      saved.teams?.[game.maps[game.active].id] && saved.squad) return upgraded
  return start(upgraded)
}

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>
export type LoadedGame = {
  game: Game
  original: string | null
  welcome?: boolean
  recovery?: string
  blocked?: boolean
}

export function loadGame(storage: () => StorageAccess, demo = false): LoadedGame {
  const currentKey = demo ? demoKey : saveKey
  const empty = () => ({ ...freshGame(demo), demo })
  let original: string | null = null
  let recovery: string | undefined
  let blocked = false
  for (const key of demo ? [demoKey,'questline.v5.7.demo','questline.v5.6.demo','questline.v5.5.demo'] : versions) {
    let raw: string | null
    try {
      raw = storage().getItem(key)
    } catch {
      return { game: empty(), welcome: !demo, original, recovery, blocked: true }
    }
    if (key === currentKey) original = raw
    if (raw === null) continue
    try {
      const parsed = JSON.parse(raw)
      if (!demo && parsed?.welcome === true)
        return { game: empty(), welcome: true, original }
      return { game: { ...migrate({ ...parsed, demo }), demo }, original, recovery, blocked }
    } catch {
      recovery ??= raw
      try {
        let stamp = Date.now()
        while (storage().getItem('questline.backup.' + stamp) !== null) stamp++
        const backup = 'questline.backup.' + stamp
        storage().setItem(backup, raw)
      } catch {
        // Never replace the only copy of an unreadable current save.
        if (key === currentKey) blocked = true
      }
    }
  }
  return { game: empty(), welcome: !demo, original, recovery, blocked }
}
