import { createId } from '../lib/id'
import type { Game } from '../types/game'

export type Target = { mapId: string; id: string }
export type Session = {
  id: string
  total: number
  remaining: number
  end?: number
  target?: Target
  label?: string
}
export type SessionRecord = {
  id: string
  seconds: number
  ended: number
  date: number
  target?: Target
  label?: string
}
export function startClock(minutes: number, target?: Target, label?: string, now = Date.now()): Session {
  const total = Math.round(minutes) * 60000
  if (!(total >= 60000 && total <= 10800000)) throw Error('Choose 1 to 180 minutes.')
  return { id: createId(), total, remaining: total, end: now + total, target, label }
}
export const left = (s: Session, now = Date.now()) =>
  s.end == null ? s.remaining : Math.min(s.remaining, Math.max(0, s.end - now))
export const toggleClock = (s: Session, now = Date.now()): Session =>
  s.end == null ? { ...s, end: now + s.remaining } : { ...s, end: undefined, remaining: left(s, now) }
export function settle(game: Game, now = Date.now()): Game {
  const s = game.focus
  if (!s?.end || now < s.end) return game
  const log = game.focusLog ?? []
  if (log.some((v) => v.id === s.id)) return { ...game, focus: undefined }
  const d = new Date(s.end)
  const date = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  return {
    ...game,
    focus: undefined,
    focusLog: [
      ...log,
      { id: s.id, seconds: s.total / 1000, date, ended: s.end, target: s.target, label: s.label },
    ],
  }
}
export function clock(ms: number) {
  const sec = Math.ceil(ms / 1000)
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')
}
export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm'
}
