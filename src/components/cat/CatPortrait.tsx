import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Outfit } from '../../store/profile'
import { companionFor, type Companion } from '../../data/companions'
import type { registerCatInstance } from './catEngine'
import { cycle, type CatPose } from './poses'
import { CompanionPicture } from './CompanionPicture'

const motionQuery = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')
function watchMotion(update: () => void) {
  if (!motionQuery) return () => {}
  motionQuery.addEventListener?.('change', update)
  return () => motionQuery.removeEventListener?.('change', update)
}
function reducedMotion() {
  return !!motionQuery && motionQuery.matches
}

// Shared by the game and the online profile. No local save is loaded in online mode.
type PortraitProps = {
  outfit?: Outfit
  variant?: number
  days?: number
  catName?: string
  mood?: '' | 'happy' | 'focused'
  animate?: boolean
  live?: boolean
  petted?: boolean
  size: number
  webgl: boolean
  pose?: CatPose | 'auto'
}

export function CatPortrait({ outfit, variant = 0, size, catName, days = 0, animate = true, live = true,
  petted, webgl, mood = '', pose = 'auto' }: PortraitProps) {
  const coat = companionFor(outfit?.coat, variant)
  const reduced = useSyncExternalStore(watchMotion, reducedMotion, () => false)
  const animations = animate && !reduced
  const [step, setStep] = useState(0)
  const away = !outfit && days >= 21
  const cycleOn = pose === 'auto' && live && animations && !away && !mood && !petted
  useEffect(() => {
    if (!cycleOn) return
    // Finish whole 4, 5 and 6 second loops before changing the Blender scene.
    const seconds = [16, 10, 18, 5][step]
    const timer = window.setTimeout(() => setStep((i) => (i + 1) % cycle.length), seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [cycleOn, coat, step])
  const state: CatPose =
    pose !== 'auto' ? pose : away ? 'sleeping' : mood === 'focused' ? 'resting' : cycleOn ? cycle[step] : 'idle'
  // Remount when the asset changes so a slow load can't replace a newer pose.
  const key = [coat, state, webgl].join('/')
  return <CatArtwork key={key} {...{coat, outfit, pose:state, mood, animations, live, petted, size, webgl}}
    label={(catName && catName !== coat ? catName + ' · ' : '') + coat + ' cat, ' + state} />
}

type ArtworkProps = Pick<PortraitProps, 'outfit' | 'size' | 'webgl' | 'mood' | 'petted'> & {
  coat: Companion
  pose: CatPose
  label: string
  animations: boolean
  live: boolean
}

function CatArtwork({ webgl, label, coat, pose, outfit, mood, animations, live, petted, size }: ArtworkProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const controller = useRef<ReturnType<typeof registerCatInstance> | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const dressed = !!outfit && (outfit.collar !== 'No collar' || outfit.accessory !== 'None')
  const useModel = webgl && (live || dressed)
  const moving = animations && live
  const latest = useRef({ outfit, moving })
  latest.current = { outfit, moving }
  useEffect(() => {
    if (!useModel) return
    let active = true
    let release: (() => void) | undefined
    // Static portraits and 2D mode can render without loading Three.js.
    Promise.all([import('./catEngine'), import('./companionModel')]).then(async ([
      { registerCatInstance, supportsCompanion3D }, { acquireCompanion },
    ]) => {
      if (!active) return
      if (!supportsCompanion3D()) {
        setFailed(true)
        return
      }
      const handle = acquireCompanion(coat, pose)
      release = handle.release
      const model = await handle.model
      if (active && canvasRef.current) {
        controller.current = registerCatInstance(canvasRef.current, model, latest.current, setReady)
      }
    }).catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      controller.current?.destroy()
      controller.current = null
      release?.()
    }
  }, [useModel, coat, pose])
  useEffect(() => { controller.current?.update(latest.current) }, [outfit, moving])

  const rendered = useModel && ready
  return (
    <span
      role="img"
      aria-label={label}
      className="dressed-cat"
      data-coat={coat}
      data-state={pose}
      data-mood={petted && animations ? 'happy' : mood}
      data-alive={moving}
      data-3d={!webgl ? 'off' : failed ? 'fallback' : rendered ? 'ready' : useModel ? 'pending' : 'poster'}
      data-motion={animations ? undefined : 'off'}
      style={{ width: size, height: size * 0.85 }}
    >
      {useModel && <canvas ref={canvasRef} className="cat-3d-canvas" aria-hidden="true" />}
      {!rendered && <CompanionPicture name={coat} pose={pose} moving={moving} outfit={outfit} poster={webgl && !failed} />}
      {outfit?.effect === 'Stardust' && <i aria-hidden className="companion-stars">✦</i>}
      {pose === 'sleeping' && <i aria-hidden="true" className="cat-dream">z</i>}
    </span>
  )
}
