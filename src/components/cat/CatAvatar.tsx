import { useGame } from '../../store/useGameStore'
import type { Outfit } from '../../store/profile'
import type { CatPose } from './poses'
import { CatPortrait } from './CatPortrait'

type Props = {
  days?: number
  size?: number
  variant?: number
  mine?: boolean
  preview?: Outfit
  interactive?: boolean
  pose?: CatPose | 'auto'
  petted?: boolean
}

export function CatAvatar({ days = 0, size = 52, variant = 0, mine, preview, interactive, pose = 'auto', petted }: Props) {
  const profile = useGame((s) => s.game.profile)
  const mood = useGame((s) => {
    if (!mine || !s.game.profile.animations) return ''
    if (s.dialog === 'focus') return 'focused'
    return s.toast.startsWith('+') ? 'happy' : ''
  })
  return <CatPortrait
    outfit={preview ?? (mine ? profile.outfit : undefined)}
    catName={mine ? profile.catName : undefined}
    webgl={profile.catStyle !== '2D'}
    live={Boolean(interactive || (!preview && size >= 45))}
    animate={profile.animations}
    {...{ days, size, variant, mood, pose, petted }}
  />
}
