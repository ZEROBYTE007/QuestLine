import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useGame } from '../../store/useGameStore'
import type { Outfit } from '../../store/profile'
import { registerCatInstance, type CatInstanceProps } from './catEngine'
import { coatOf, cycle, traits, type CatPose } from './poses'
import { CatIllustration } from './CatIllustration'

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

const motionQuery = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')
function watchMotion(update: () => void) {
  if (!motionQuery) return () => {}
  motionQuery.addEventListener?.('change', update)
  return () => motionQuery.removeEventListener?.('change', update)
}
function reducedMotion() {
  return !!motionQuery && motionQuery.matches
}

export function CatAvatar({
  days = 0,
  size = 52,
  variant = 0,
  mine,
  preview,
  interactive,
  pose = 'auto',
  petted,
}: Props) {
  const profile = useGame((s) => s.game.profile)
  const mood = useGame((s) => {
    if (!mine || !s.game.profile.animations) return ''
    if (s.dialog === 'focus') return 'focused'
    return s.toast.startsWith('+') ? 'happy' : ''
  })
  const outfit = preview ?? (mine ? profile.outfit : undefined)
  const coat = coatOf(outfit?.coat, variant)
  const personality = traits[coat]
  const reduced = useSyncExternalStore(watchMotion, reducedMotion, () => false)
  const animations = profile.animations && !reduced
  const live = Boolean(interactive || (!preview && size >= 45))
  const [step, setStep] = useState(0)
  const away = !outfit && days >= 21
  const cycleOn = pose === 'auto' && live && animations && !away && !mood && !petted
  useEffect(() => {
    if (!cycleOn) return
    const seconds = [personality.idle, 12, personality.nap, 6][step]
    const timer = window.setTimeout(() => setStep((i) => (i + 1) % cycle.length), seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [cycleOn, personality, step])
  const state: CatPose =
    pose !== 'auto' ? pose : away ? 'sleeping' : mood === 'focused' ? 'resting' : cycleOn ? cycle[step] : 'idle'
  const webgl = profile.catStyle !== '2D'
  const hostRef = useRef<HTMLSpanElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const controllerRef = useRef<ReturnType<typeof registerCatInstance> | null>(null)
  const [ready, setReady] = useState(false)
  const props: CatInstanceProps = {
    coat,
    outfit,
    pose: state,
    mood,
    animations,
    live,
    petted,
    size,
    onReady: setReady,
  }
  const latest = useRef(props)
  latest.current = props
  useEffect(() => {
    setReady(false)
    if (!webgl || !hostRef.current || !canvasRef.current) return
    const controller = registerCatInstance(hostRef.current, canvasRef.current, latest.current)
    controllerRef.current = controller
    return () => {
      controllerRef.current = null
      controller.destroy()
    }
  }, [webgl])
  useEffect(() => {
    controllerRef.current?.update(props)
  })

  const rendered = webgl && ready
  return (
    <span
      ref={hostRef}
      role="img"
      aria-label={(outfit ? profile.catName + ' · ' : '') + coat + ' cat, ' + state}
      className="dressed-cat"
      data-coat={coat}
      data-state={state}
      data-mood={petted && animations ? 'happy' : mood}
      data-alive={animations && live}
      data-3d={rendered ? 'ready' : webgl ? 'pending' : 'off'}
      data-motion={animations ? undefined : 'off'}
      style={{ width: size, height: size * 0.85 }}
    >
      {webgl && <canvas ref={canvasRef} className="cat-3d-canvas" aria-hidden="true" />}
      {!rendered && (
        <CatIllustration
          coat={coat}
          pose={state}
          outfit={outfit}
          happy={animations && (mood === 'happy' || !!petted)}
        />
      )}
      {state === 'sleeping' && (
        <i aria-hidden="true" className="cat-dream">
          z
        </i>
      )}
    </span>
  )
}
