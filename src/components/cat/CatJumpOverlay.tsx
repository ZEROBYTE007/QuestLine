import { motion, useReducedMotion } from 'motion/react'
import type { XYPosition } from '@xyflow/react'
import { openPlayer } from '../../Lobby'
import { useGame } from '../../store/useGameStore'
import { height, width } from '../roadmap/layout'
import { CatAvatar } from './CatAvatar'
import { perch, playersOnMap } from './perch'

export function CatJumpOverlay({ positions }: { positions: Record<string, XYPosition> }) {
  const { game, jump, wiggle } = useGame()
  const reduced = useReducedMotion() || !game.profile.animations
  const map = game.maps[game.active]
  const chapters = map.nodes.filter(n => n.kind !== 'Quest')
  const players = playersOnMap(game, chapters)

  return <>{players.map((player, i) => {
    const { name, spot, idleDays } = player
    const node = chapters[spot] ?? map.nodes[0]
    const pos = node && positions[node.id]
    if (!pos) return null
    const moving = !reduced && jump?.who === name && jump.to === node.id
    const prev = moving ? positions[jump.from] : undefined
    const dx = (prev?.x ?? pos.x) - pos.x, dy = (prev?.y ?? pos.y) - pos.y
    const lift = 105 + Math.abs(dy) / 2
    const group = players.filter(p => p.spot === spot)
    const seat = perch(group.length, group.indexOf(player), i === 0)
    // Older mobile layouts and manually placed cards can leave a narrow gap.
    // Fit the cat into the available space without rewriting the saved layout.
    const x = pos.x + seat.offset
    const room = Object.values(positions).reduce((gap, other) =>
      other.y < pos.y && Math.abs(other.x - x) < (width + seat.size) / 2
        ? Math.min(gap, pos.y - other.y - height) : gap, Infinity)
    const label = room >= 76
    const size = Math.min(seat.size, Math.max(32, Math.floor((room - (label ? 29 : 8)) / .85)))
    const hit = Math.min(size, seat.spacing)
    return <div key={name + (moving ? jump.key : '')} className="rider" style={{ left: x, top: pos.y - height / 2 }}>
      {prev && <svg className="trail" width="1" height="1">
        <motion.path d={`M${dx} ${dy} Q${dx / 2} ${dy / 2 - 2 * lift} 0 0`} stroke="currentColor"
          strokeDasharray="4 6" strokeWidth="2" fill="none" initial={{opacity:1}} animate={{opacity:[1,1,0]}}
          transition={{times:[0,.42,1],duration:1.55}}/>
      </svg>}
      <motion.div data-crowded={hit < 65} className="jumper nopan nodrag" role="button" tabIndex={0} aria-label={'View ' + name} title={name}
        style={{ width: hit, left: -hit / 2 }} onClick={() => openPlayer(name)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPlayer(name) } }}
        initial={false} animate={prev ? {
          x:[dx,dx*.75,dx*.5,dx*.25,0,0], y:[dy,dy*.75-.75*lift,dy*.5-lift,dy*.25-.75*lift,0,0],
          scaleY:[1,1.08,1,1.08,.76,1],
        } : {}} transition={{duration:.8,ease:'linear'}}>
        {label && <span className={i ? '' : 'mine'}>{name}</span>}
        <motion.div animate={{rotate:!reduced && wiggle === name ? [0,-18,18,-15,15,0] : 0}}>
          <CatAvatar mine={i === 0} days={idleDays} size={size} variant={i} interactive/>
        </motion.div>
      </motion.div>
    </div>
  })}</>
}
