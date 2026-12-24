import { phaseOf, tasks, taskById } from '../components/map/tasks'
import type { Game, Roadmap, SkillNode } from '../types/game'
import { useGame } from '../store/useGameStore'
import { canEdit } from '../world'
import { availableXP, banked, type Credit } from '../store/season'
import type { Target } from './time'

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
export const overdue = (t: SkillNode) => !t.done && !t.unscheduled && t.due < 0
export function canSchedule(game: Game, map: Roadmap) {
  return !locked(map) && canEdit({ ...game, squad: game.teams?.[map.id] ?? game.squad })
}

// A phase step normally inherits its parent's date. Override just the scheduled
// step so its siblings (including completed ones) keep their original dates.
export function moveToToday(game: Game, target?: Target) {
  let count = 0
  const maps = game.maps.map((map) => {
    if ((target && target.mapId !== map.id) || !canSchedule(game, map)) return map
    const ids = new Set(entries(map).filter((t) =>
      target ? t.id === target.id && !t.done && !dueNow(t) : overdue(t)
    ).map((t) => t.id))
    if (!ids.size) return map
    count += ids.size
    const nodes = map.nodes.map((node) => {
      if (ids.has(node.id)) return { ...node, due: 0, unscheduled: false }
      if (node.kind !== 'Phase') return node
      let dates: Record<number, number> | undefined
      node.steps.forEach((_, i) => {
        if (ids.has(node.id + ':' + i)) {
          dates ??= { ...node.stepDue }
          dates[i] = 0
        }
      })
      return dates ? { ...node, stepDue: dates } : node
    })
    return { ...map, nodes }
  })
  return { maps, count }
}
function credit(m: Roadmap, t: SkillNode) {
  const direct = (t as SkillNode & { award?: Credit }).award
  if (direct) return direct
  const parent = phaseOf(m, t.id) as (SkillNode & { parts?: Record<string, Credit> }) | undefined
  return parent?.parts?.[t.id]
}
export const reward = (m: Roadmap, t: SkillNode) => t.done ? credit(m, t) : undefined
export function reviewOnly(g: Game, m: Roadmap, t: SkillNode) {
  const paid = credit(m, t)
  return paid ? banked(g, paid) : t.done
}
export function xpLabel(g: Game, m: Roadmap, t: SkillNode) {
  if (!t.done && reviewOnly(g, m, t)) return 'Review'
  if (t.done && !reward(m,t)) return 'Done'
  const amount = reward(m, t)?.xp ?? availableXP(g, t)
  return amount ? '+' + amount + ' XP' : '0 XP'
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
    game: { ...s.game, active: index, resume:{page:'Map',mapId:s.game.maps[index].id} },
    page: s.page === 'Studio' ? 'Studio' : 'Map',
    selected: '',
    jump: undefined,
    dialog: '',
    searchHit: undefined,
  })
}

export function openOnMap(map: Roadmap, task?: SkillNode) {
  const { game, set } = useGame.getState()
  const index = game.maps.findIndex((v) => v.id === map.id)
  if (index < 0 || !live(game.maps[index])) return
  const orphan = task?.kind === 'Quest' && !phaseOf(map, task.id) && map.nodes.some((v) => v.kind !== 'Quest')
  set({
    page: orphan ? 'Studio' : 'Map',
    dialog: '',
    focusTarget: undefined,
    selected: task?.id ?? '',
    game: index === game.active ? game : { ...game, active: index },
    jump: undefined,
    searchHit: task && { mapId: map.id, id: task.id, key: Date.now() },
  })
}
