import type { Game, SkillNode } from '../types/game'

export const seasonDays = 90
export const dailyCap = 500
export const levelSize = 500
export const ranks = [
  { name: 'Bronze', floors: [0, 200, 500], color: '#d29968' },
  { name: 'Silver', floors: [900, 1400, 2000], color: '#b2c5d6' },
  { name: 'Gold', floors: [2800, 3700, 4700], color: '#f2bd4e' },
  { name: 'Platinum', floors: [6000, 7500, 9000], color: '#72d7c5' },
  { name: 'Diamond', floors: [11000, 13000, 15000], color: '#7ebafa' },
  { name: 'Master', floors: [17500, 20000, 22500], color: '#bc98fa' },
  { name: 'Grandmaster', floors: [27000], color: '#f08392' },
  { name: 'Apex', floors: [36000], color: '#ffc963' },
]
export const ladder = ranks.flatMap(({ name, floors, color }, tier) =>
  floors.map((floor, division) => ({
    tier, floor, color, division,
    name: floors.length === 1 ? name : name + ' ' + ['III', 'II', 'I'][division],
  })),
)
export function rankInfo(xp: number) {
  let index = 0
  while (index + 1 < ladder.length && xp >= ladder[index + 1].floor) index++
  const current = ladder[index]
  const next = ladder[index + 1] as typeof current | undefined
  const progress = next ? 100 * (xp - current.floor) / (next.floor - current.floor) : 100
  return { ...current, next, progress, remaining: next ? next.floor - xp : 0 }
}
export const rank = (xp: number, _game?: Game) => rankInfo(xp).name
export const level = (xp: number) => 1 + Math.floor(xp / levelSize)
export const levelFor = (g: Game) => level(g.lifetimeXp)
export const levelProgress = (g: Game) => (g.lifetimeXp % levelSize) * 100 / levelSize
export const multiplier = (streak: number) => streak >= 7 ? 1.25 : 1
export const formatXP = (value: number) => value.toLocaleString('en-US')

export interface SeasonResult {
  number: number
  xp: number
  peak: number
  rank: string
  tasks: number
  bosses: number
  gold: number
  ended: number
}
export interface Progression {
  lifetimeXp: number
  seasonNumber: number
  seasonPeak: number
  seasonTasks: number
  seasonBosses: number
  seasonGold: number
  seasonHistory: SeasonResult[]
  recapSeenThrough: number
}
export function newProgression(): Progression {
  return {
    lifetimeXp: 0, seasonNumber: 1, seasonPeak: 0, seasonTasks: 0,
    seasonBosses: 0, seasonGold: 0, seasonHistory: [], recapSeenThrough: 0,
  }
}

// V5.6 had a single XP balance. Preserve the old demo's level offset exactly once.
export function readProgression(saved: Game): Progression {
  const valid = (v: number) => Number.isSafeInteger(v) && v >= 0
  if (!valid(saved.xp) || !valid(saved.daily) || saved.daily > dailyCap ||
      !Number.isInteger(saved.day) || saved.day < 1 || saved.day > seasonDays)
    throw Error('Invalid XP or season day')
  if (saved.version !== '5.7' && saved.version !== '5.8') {
    const start = saved.lastDay - saved.day + 1
    const tasks = Object.entries(saved.activityDays ?? {}).reduce((n, [date, v]) =>
      +date >= start && +date <= saved.lastDay ? n + v.tasks : n, 0)
    const bosses = saved.maps.reduce((n, m) =>
      n + m.nodes.filter((v) => v.done && (v.kind === 'Boss' || v.challenge)).length, 0)
    return {
      ...newProgression(), lifetimeXp: saved.xp + (saved.personal ? 0 : 7660),
      seasonPeak: saved.xp, seasonTasks: tasks, seasonBosses: bosses,
    }
  }
  const { lifetimeXp, seasonNumber, seasonPeak, seasonTasks, seasonBosses, seasonGold, seasonHistory, recapSeenThrough } = saved
  if (![lifetimeXp, seasonNumber, seasonPeak, seasonTasks, seasonBosses, seasonGold, recapSeenThrough].every(valid)
      || !seasonNumber || lifetimeXp < saved.xp || recapSeenThrough > seasonNumber
      || !Array.isArray(seasonHistory) || seasonHistory.some((v, i) =>
        !v || ![v.number,v.xp,v.peak,v.tasks,v.bosses,v.gold,v.ended].every(valid) ||
        !v.number || v.number >= seasonNumber || v.peak < v.xp || typeof v.rank !== 'string' ||
        (i > 0 && v.number >= seasonHistory[i - 1].number))) throw Error('Invalid season history or lifetime XP')
  return { lifetimeXp, seasonNumber, seasonPeak, seasonTasks, seasonBosses, seasonGold, seasonHistory, recapSeenThrough }
}

export function summary(g: Game): SeasonResult {
  return {
    number: g.seasonNumber, xp: g.xp, peak: Math.max(g.seasonPeak, g.xp),
    rank: rank(g.xp), tasks: g.seasonTasks, bosses: g.seasonBosses, gold: g.seasonGold,
    ended: g.lastDay + seasonDays - g.day,
  }
}

// elapsed counts full season boundaries. Never manufacture trophies for wholly absent seasons.
function advance(g: Game, elapsed: number, nextDay: number): Game {
  return {
    ...g, xp: 0, day: nextDay, seasonNumber: g.seasonNumber + elapsed,
    seasonHistory: [summary(g), ...g.seasonHistory],
    seasonTasks: 0, seasonBosses: 0, seasonGold: 0, seasonPeak: 0, sprint: false,
  }
}

export function startNextSeason(g: Game, expected: number): Game {
  if (g.day !== seasonDays || g.seasonNumber !== expected) return g
  // A manual start on the last day must never reopen today's XP cap or gold claim.
  return { ...advance(g, 1, 1), recapSeenThrough: expected }
}

export function rollToDay(g: Game, today: number): Game {
  const diff = today - g.lastDay
  if (diff <= 0) return g
  const index = g.day - 1 + diff
  const elapsed = Math.floor(index / seasonDays)
  const day = index % seasonDays + 1
  const next = elapsed ? advance(g, elapsed, day) : g
  return {
    ...next, day, lastDay: today, daily: 0, idleDays: g.idleDays + diff,
    streak: diff > 1 || !g.daily ? 0 : g.streak,
    maps: g.maps.map((m) => ({
      ...m,
      nodes: m.nodes.map((n) => ({
        ...n, due: n.unscheduled ? 0 : n.due - diff,
        stepDue: n.stepDue && Object.fromEntries(Object.entries(n.stepDue).map(([i, due]) => [i, due - diff])),
      })),
    })),
  }
}

export function dueRecap(g: Game) {
  const number = g.day === seasonDays ? g.seasonNumber : g.seasonHistory[0]?.number
  return number && number > g.recapSeenThrough ? number : undefined
}

export type Credit = { day: number; xp: number; season?: number }
export function banked(g: Game, credit?: Credit) {
  return !!credit && (credit.day !== g.lastDay || (credit.season ?? 1) !== g.seasonNumber)
}
export function availableXP(g: Game, task: SkillNode) {
  return Math.max(0, Math.min(dailyCap - g.daily, Math.round(task.xp * multiplier(g.streak))))
}
