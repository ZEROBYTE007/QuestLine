import { WebGLRenderer } from 'three'
import type { CompanionModel } from './companionModel'
import type { Outfit } from '../../store/profile'

type Settings = { outfit?: Outfit; moving: boolean }
type Entry = {
  canvas: HTMLCanvasElement
  model: CompanionModel
  settings: Settings
  ready: (value: boolean) => void
  visible: boolean
  dirty: boolean
  turn: number
  target: number
  started: number
}

// One off-screen WebGL context serves all visible 3D portraits. Small static
// portraits use the Blender renders and don't need a context or a model.
const entries = new Set<Entry>()
let renderer: WebGLRenderer | undefined
let unavailable = false
let lost = false
let frame = 0
let lastDraw = 0

export function supportsCompanion3D() {
  if (renderer) return true
  if (unavailable || typeof WebGL2RenderingContext === 'undefined') return false
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    renderer.setClearColor(0, 0)
    renderer.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      lost = true
      for (const entry of entries) entry.ready(false)
    })
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      lost = false
      invalidate()
    })
    return true
  } catch {
    unavailable = true
    return false
  }
}

function schedule() {
  if (!frame && !document.hidden && !lost) frame = requestAnimationFrame(paint)
}
function invalidate() {
  for (const entry of entries) entry.dirty = true
  schedule()
}
function paint(now: number) {
  frame = 0
  if (!renderer || lost || document.hidden) return
  if (now - lastDraw < 30) return schedule()
  lastDraw = now
  let live = false
  for (const entry of entries) {
    const { canvas, settings } = entry
    if (!entry.visible || (!settings.moving && !entry.dirty)) continue
    const width = canvas.clientWidth
    if (!width) continue
    const ctx = canvas.getContext('2d')
    if (!ctx) continue
    live ||= settings.moving
    // Oversample small cats so they stay crisp as the player zooms into a map.
    const size = width <= 128 ? 256 : width <= 220 ? 384 : 640
    const height = Math.round(size * .85)
    if (canvas.width !== size) {
      canvas.width = size
      canvas.height = height
    }
    if (renderer.domElement.width !== size) renderer.setSize(size, height, false)
    entry.turn = settings.moving ? entry.turn + .16 * (entry.target - entry.turn) : 0
    entry.model.render(renderer, settings.moving ? (now - entry.started) / 1000 : 0, settings.outfit, entry.turn)
    ctx.clearRect(0, 0, size, height)
    ctx.drawImage(renderer.domElement, 0, 0)
    if (entry.dirty) entry.ready(true)
    entry.dirty = false
  }
  if (live) schedule()
}

export function registerCatInstance(canvas: HTMLCanvasElement, model: CompanionModel, settings: Settings,
  ready: Entry['ready']) {
  const entry: Entry = { canvas, model, settings, ready, dirty: true, visible: true, started: performance.now(), turn: 0, target: 0 }
  const host = canvas.closest<HTMLElement>('.cat-stage,.cat-tag,.jumper,.first-pet,.online-cat')
  function look(e: PointerEvent) {
    if (!host || e.pointerType === 'touch' || !entry.settings.moving) return
    const rect = host.getBoundingClientRect()
    entry.target = Math.max(-.2, Math.min(.2, ((e.clientX - rect.left) / rect.width - .5) * .42))
  }
  function reset() { entry.target = 0 }
  host?.addEventListener('pointermove', look)
  host?.addEventListener('pointerleave', reset)
  const visibility = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([item]) => {
    entry.visible = item.isIntersecting
    if (entry.visible) schedule()
  })
  visibility?.observe(canvas)
  if (entries.size === 0) {
    window.addEventListener('resize', invalidate)
    document.addEventListener('visibilitychange', schedule)
  }
  entries.add(entry)
  schedule()
  return {
    update(next: Settings) {
      entry.settings = next
      entry.dirty = true
      schedule()
    },
    destroy() {
      host?.removeEventListener('pointermove', look)
      host?.removeEventListener('pointerleave', reset)
      visibility?.disconnect()
      entries.delete(entry)
      if (entries.size) return
      window.removeEventListener('resize', invalidate)
      document.removeEventListener('visibilitychange', schedule)
      cancelAnimationFrame(frame)
      frame = 0
    },
  }
}
