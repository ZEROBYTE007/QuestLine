import { phaseOf, tasks, taskById } from '../components/map/tasks'
import type { Game, Roadmap, SkillNode } from '../types/game'
import { useGame } from '../store/useGameStore'

export const live = (m: Roadmap) => !m.archivedAt && !m.vacant
export function locked(m: Roadmap) {
  if (!live(m)) return 'Archived'
  if (m.paused) return 'Paused'
  if (m.start && new Date(m.start + 'T00:00:00') > new Date()) return 'Starts ' + m.start
  return ''
}
export function entries(m: Roadmap) {
  const list: SkillNode[] = []
  const seen = new Set<string>()
  for (const n of m.nodes)
    if (n.kind === 'Phase')
      for (const t of tasks(m, n)) {
        list.push(t)
        seen.add(t.id)
      }
  return list.concat(m.nodes.filter((n) => n.kind !== 'Phase' && !seen.has(n.id)))
}
export const completePhase = (rows: SkillNode[]) =>
  rows.some((t) => t.done) && rows.every((t) => t.done || t.optional)
export const todayRows = (game: Game) =>
  game.maps.filter((m) => !locked(m)).flatMap((map) => entries(map).map((task) => ({ map, task })))
export const dueNow = (t: SkillNode) => !t.unscheduled && t.due === 0
type Award = { day: number; xp: number }
export function reward(m: Roadmap, t: SkillNode) {
  if (!t.done) return
  const direct = (t as SkillNode & { award?: Award }).award
  if (direct) return direct
  const parent = phaseOf(m, t.id) as (SkillNode & { parts?: Record<string, Award> }) | undefined
  return parent?.parts?.[t.id]
}
export const completedToday = (m: Roadmap, t: SkillNode, day: number) => {
  const when = reward(m, t)?.day
  return t.done && (when === day || (when == null && dueNow(t)))
}
export function requestTask(map: Roadmap, id: string) {
  const s = useGame.getState(),
    m = s.game.maps.find((v) => v.id === map.id)
  if (!m || locked(m)) return
  const t = taskById(m, id)
  if (!t || t.kind === 'Phase') return
  if (t.done) s.set({ dialog: 'reopen', pendingTask: { mapId: m.id, id } })
  else s.finish(id, undefined, undefined, m.id)
}
export function selectMap(index: number) {
  const s = useGame.getState()
  if (!s.game.maps[index] || !live(s.game.maps[index])) return
  s.set({
    game: { ...s.game, active: index },
    selected: '',
    jump: undefined,
    dialog: '',
    searchHit: undefined,
  })
}
