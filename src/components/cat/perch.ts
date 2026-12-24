import type { Game, SkillNode } from '../../types/game'
import { cats } from '../../world'
import { phaseOf } from '../map/tasks'

export function playersOnMap(game: Game, chapters: SkillNode[]) {
  const map = game.maps[game.active]
  const current = phaseOf(map, map.current)?.id ?? map.current
  const spot = Math.max(0, chapters.findIndex(n => n.id === current))
  const friends = cats(game) as typeof game.squad.members
  return [
    { name: 'You', spot, idleDays: game.idleDays },
    ...friends.map(f => ({ ...f, spot: Math.max(0, Math.min(f.spot, chapters.length - 1)) })),
  ]
}

// Keep a solo kitten prominent and a group within the width of a phase.
export function perch(count: number, seat: number, mine: boolean) {
  const spacing = count === 1 ? 114 : Math.min(82, 212 / count)
  return {
    spacing,
    offset: (seat - (count - 1) / 2) * spacing,
    size: count === 1 ? (mine ? 114 : 98) : Math.round(spacing * (mine ? 1.15 : 1.04)),
  }
}
