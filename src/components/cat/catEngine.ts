import * as THREE from 'three'
import type { Outfit } from '../../store/profile'
import {
  CatSceneRig,
  resolveAccentHex,
  type CatPlacement,
  type CatRenderPose,
  type CatThemeConfig,
} from './catModel'

import type { CatPose, Coat } from './poses'

export interface CatInstanceProps {
  coat: Coat
  outfit?: Outfit
  pose: CatPose
  mood: '' | 'happy' | 'focused'
  animations: boolean
  live: boolean
  petted?: boolean
  size: number
  onReady?: (ready: boolean) => void
}

interface CatEntry {
  host: HTMLElement
  canvas: HTMLCanvasElement
  props: CatInstanceProps
  placement: CatPlacement
  inPicker: boolean
  visible: boolean
  hovered: boolean
  near: number
  lookX: number
  lookY: number

  // Posture & natural cycle state
  nextBlinkAt: number
  blinkUntil: number
  happyUntil: number
  phaseOffset: number
  readySent: boolean
  lastStaticKey: string
  staticWidth?: number
  staticHeight?: number

  // Smoothed animation values
  sitBlend: number
  sleepBlend: number
  stretch: number
  wiggle: number
  sleepTail: number
  happy: number
  focus: number
  smoothLookX: number
  smoothLookY: number
  lastRect?: DOMRect
}

const entries = new Set<CatEntry>()
const staticCache = new Map<string, HTMLCanvasElement>()

let renderer: THREE.WebGLRenderer | null = null
let rig: CatSceneRig | null = null
let webglFailed = false
let contextLost = false
let curGLW = 0
let curGLH = 0

let rafId = 0
let lastTick = 0
let listenersAttached = false
let observer: IntersectionObserver | null = null
let themeObserver: MutationObserver | null = null
let pointerActive = false
let pointerX = 0
let pointerY = 0
let cachedThemeKey = ''

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt))
}

function detectPlacement(el: HTMLElement): CatPlacement {
  if (el.closest('.cat-stage')) return 'stage'
  if (el.closest('.first-pet')) return 'welcome'
  if (el.closest('.cat-tag, .jumper')) return 'map'
  if (el.closest('.hud')) return 'hud'
  if (el.closest('.today-cat, .profile-avatar, .ql-focus, .tour-card')) return 'portrait'
  return 'compact'
}

function readTheme(placement: CatPlacement): CatThemeConfig {
  const root = document.documentElement
  const dark = root.dataset.theme === 'Dark'
  const accentName = root.dataset.accent || 'Gold'
  return {
    dark,
    accentHex: resolveAccentHex(accentName, dark),
    placement,
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function isJsdom(): boolean {
  const ua =
    (typeof window !== 'undefined' ? window.navigator?.userAgent : '') ||
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  return /jsdom/i.test(ua)
}

function ensureRenderer(): { renderer: THREE.WebGLRenderer; rig: CatSceneRig } | null {
  if (webglFailed || contextLost || typeof document === 'undefined') return null
  if (isJsdom()) {
    webglFailed = true
    return null
  }
  if (renderer && rig) return { renderer, rig }

  try {
    const glCanvas = document.createElement('canvas')
    const gl = glCanvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    if (!gl) {
      webglFailed = true
      return null
    }

    renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      context: gl,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    })
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x000000, 0)
    glCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      contextLost = true
      staticCache.clear()
      for (const entry of entries) {
        entry.readySent = false
        entry.lastStaticKey = ''
        entry.props.onReady?.(false)
      }
    })
    glCanvas.addEventListener('webglcontextrestored', () => {
      contextLost = false
      scheduleTick()
    })
    rig = new CatSceneRig()
    return { renderer, rig }
  } catch {
    webglFailed = true
    renderer = null
    rig = null
    return null
  }
}

function pickBucket(pxWidth: number): { w: number; h: number } {
  const w = pxWidth <= 110 ? 128 : pxWidth <= 240 ? 256 : 512
  return { w, h: Math.round(w * 0.85) }
}

function renderToTarget(entry: CatEntry, pose: CatRenderPose, theme: CatThemeConfig): boolean {
  const engine = ensureRenderer()
  if (!engine) return false

  const ctx = entry.canvas.getContext('2d')
  if (!ctx) return false

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const rect = entry.lastRect
  const cssW = Math.max(24, Math.round(rect?.width || entry.props.size))
  const cssH = Math.max(20, Math.round(rect?.height || cssW * 0.85))
  const destW = Math.min(512, Math.round(cssW * dpr))
  const destH = Math.min(436, Math.round(cssH * dpr))

  if (entry.canvas.width !== destW || entry.canvas.height !== destH) {
    entry.canvas.width = destW
    entry.canvas.height = destH
  }

  const bucket = pickBucket(destW)
  if (curGLW !== bucket.w || curGLH !== bucket.h) {
    engine.renderer.setSize(bucket.w, bucket.h, false)
    curGLW = bucket.w
    curGLH = bucket.h
  }

  engine.rig.applyAppearance(entry.props.coat, entry.props.outfit, theme)
  engine.rig.applyPose(pose)
  engine.renderer.render(engine.rig.scene, engine.rig.camera)

  ctx.clearRect(0, 0, destW, destH)
  ctx.drawImage(engine.renderer.domElement, 0, 0, bucket.w, bucket.h, 0, 0, destW, destH)
  return true
}

function staticKeyFor(entry: CatEntry, theme: CatThemeConfig, bucketW: number): string {
  const o = entry.props.outfit
  return [
    entry.props.coat,
    o?.collar ?? 'No collar',
    o?.accessory ?? 'None',
    o?.effect ?? 'No effect',
    entry.props.pose,
    entry.props.mood === 'focused' ? '1' : '0',
    theme.dark ? 'D' : 'L',
    theme.accentHex,
    theme.placement,
    bucketW,
  ].join('|')
}

function drawStatic(entry: CatEntry, theme: CatThemeConfig): boolean {
  const engine = ensureRenderer()
  if (!engine) return false

  const ctx = entry.canvas.getContext('2d')
  if (!ctx) return false

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cssW = Math.max(24, Math.round(entry.lastRect?.width || entry.props.size))
  const cssH = Math.max(20, Math.round(entry.lastRect?.height || cssW * 0.85))
  const destW = Math.min(512, Math.round(cssW * dpr))
  const destH = Math.min(436, Math.round(cssH * dpr))

  if (entry.canvas.width !== destW || entry.canvas.height !== destH) {
    entry.canvas.width = destW
    entry.canvas.height = destH
  }

  const bucket = pickBucket(destW)
  const key = staticKeyFor(entry, theme, bucket.w)
  if (
    entry.lastStaticKey === key &&
    entry.readySent &&
    entry.staticWidth === destW &&
    entry.staticHeight === destH
  )
    return true
  entry.staticWidth = destW
  entry.staticHeight = destH

  let cached = staticCache.get(key)
  if (!cached) {
    if (curGLW !== bucket.w || curGLH !== bucket.h) {
      engine.renderer.setSize(bucket.w, bucket.h, false)
      curGLW = bucket.w
      curGLH = bucket.h
    }
    const restPose: CatRenderPose = {
      sitBlend: entry.props.pose === 'idle' ? 0 : 1,
      sleepBlend: entry.props.pose === 'sleeping' ? 1 : 0,
      stretch: 0,
      wiggle: 0,
      sleepTail: 0,
      happy: 0,
      focus: entry.props.mood === 'focused' ? 1 : 0,
      lookX: 0,
      lookY: 0,
      blink: 0,
      jumpLift: 0,
      time: 0.4,
      phaseOffset: 0,
    }
    engine.rig.applyAppearance(entry.props.coat, entry.props.outfit, theme)
    engine.rig.applyPose(restPose)
    engine.renderer.render(engine.rig.scene, engine.rig.camera)

    cached = document.createElement('canvas')
    cached.width = bucket.w
    cached.height = bucket.h
    const cacheCtx = cached.getContext('2d')
    if (!cacheCtx) return false
    cacheCtx.drawImage(engine.renderer.domElement, 0, 0, bucket.w, bucket.h)

    if (staticCache.size >= 80) {
      const oldest = staticCache.keys().next().value
      if (oldest) staticCache.delete(oldest)
    }
    staticCache.set(key, cached)
  }

  ctx.clearRect(0, 0, destW, destH)
  ctx.drawImage(cached, 0, 0, bucket.w, bucket.h, 0, 0, destW, destH)
  entry.lastStaticKey = key
  return true
}

function updatePointerProximities() {
  if (!pointerActive) {
    for (const entry of entries) {
      entry.near = 0
      entry.lookX = 0
      entry.lookY = 0
    }
    return
  }

  // Read phase first to avoid layout thrashing
  const list = Array.from(entries).filter((e) => e.visible)
  for (const entry of list) {
    entry.lastRect = entry.host.getBoundingClientRect()
  }

  for (const entry of list) {
    const rect = entry.lastRect
    if (!rect || !rect.width || !rect.height) {
      entry.near = 0
      entry.lookX = 0
      entry.lookY = 0
      continue
    }
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = pointerX - cx
    const dy = pointerY - cy
    const radius = clamp(rect.width * 2.5, 165, 310)
    const dist = Math.hypot(dx, dy)

    if (dist >= radius) {
      entry.near = 0
      entry.lookX = 0
      entry.lookY = 0
      continue
    }

    const t = 1 - dist / radius
    entry.near = t * t * (3 - 2 * t)
    const span = radius * 0.52
    entry.lookX = clamp(dx / span, -1, 1)
    // Screen Y grows down, 3D Y grows up
    entry.lookY = clamp(-dy / span, -1, 1)
  }
}

function needsLiveLoop(): boolean {
  if (webglFailed || contextLost) return false
  if (typeof document !== 'undefined' && document.hidden) return false
  if (prefersReducedMotion()) return false
  for (const entry of entries) {
    if (!entry.visible || !entry.props.animations) continue
    if (
      entry.props.live ||
      entry.hovered ||
      (!entry.inPicker && entry.near > 0) ||
      entry.happyUntil > performance.now()
    ) {
      return true
    }
  }
  return false
}

function scheduleTick() {
  if (rafId || webglFailed || contextLost || typeof window === 'undefined') return
  rafId = window.requestAnimationFrame(tick)
}

function tick(now: number) {
  rafId = 0
  const dt = lastTick ? Math.min(0.05, (now - lastTick) / 1000) : 1 / 60
  lastTick = now

  const root = document.documentElement
  const themeKey = `${root.dataset.theme ?? ''}:${root.dataset.accent ?? ''}`
  if (themeKey !== cachedThemeKey) {
    cachedThemeKey = themeKey
    staticCache.clear()
    for (const entry of entries) entry.lastStaticKey = ''
  }

  updatePointerProximities()
  const reduced = prefersReducedMotion()

  for (const entry of entries) {
    if (!entry.visible) continue
    if (!entry.lastRect) entry.lastRect = entry.host.getBoundingClientRect()
    const theme = readTheme(entry.placement)

    const shouldAnimate =
      entry.props.animations &&
      !reduced &&
      (entry.props.live || entry.hovered || (!entry.inPicker && entry.near > 0) || entry.happyUntil > now)

    if (!shouldAnimate) {
      const ok = drawStatic(entry, theme)
      if (ok && !entry.readySent) {
        entry.readySent = true
        entry.props.onReady?.(true)
      }
      continue
    }

    entry.lastStaticKey = ''

    const isSleeping = entry.props.pose === 'sleeping'
    const isFocused = !isSleeping && entry.props.mood === 'focused'
    const stagePetted = Boolean(entry.host.closest('[data-petted="true"]'))
    const isHappy =
      !isSleeping && (entry.props.mood === 'happy' || entry.props.petted || stagePetted || entry.happyUntil > now)

    // Natural blinking
    if (!isSleeping && now >= entry.nextBlinkAt) {
      entry.blinkUntil = now + 155
      entry.nextBlinkAt = now + 2600 + Math.random() * 3400
    }
    const blinkProgress = now < entry.blinkUntil ? Math.sin(((entry.blinkUntil - now) / 155) * Math.PI) : 0

    // State targets
    const targetSleep = isSleeping ? 1 : 0
    const targetFocus = isFocused ? 1 : 0
    const targetSit = entry.props.pose === 'idle' || (isHappy && !isSleeping) ? 0 : 1

    const approach = entry.hovered ? Math.max(entry.near, 0.85) : entry.near
    const targetStretch = !isSleeping && !isFocused && entry.props.pose === 'idle' ? approach : 0
    const targetWiggle = !isSleeping && !isFocused && entry.props.pose === 'resting' ? approach : 0
    const targetSleepTail = isSleeping ? approach : 0
    const targetHappy = isHappy ? 1 : 0

    entry.sleepBlend = damp(entry.sleepBlend, targetSleep, 5.5, dt)
    entry.focus = damp(entry.focus, targetFocus, 6.0, dt)
    entry.sitBlend = damp(entry.sitBlend, targetSit, 3.6, dt)
    entry.stretch = damp(entry.stretch, targetStretch, 8.5, dt)
    entry.wiggle = damp(entry.wiggle, targetWiggle, 8.5, dt)
    entry.sleepTail = damp(entry.sleepTail, targetSleepTail, 7.5, dt)
    entry.happy = damp(entry.happy, targetHappy, 11.0, dt)
    entry.smoothLookX = damp(entry.smoothLookX, entry.lookX * (0.25 + approach * 0.75), 10.0, dt)
    entry.smoothLookY = damp(entry.smoothLookY, entry.lookY * (0.25 + approach * 0.75), 10.0, dt)

    const pose: CatRenderPose = {
      sitBlend: entry.sitBlend,
      sleepBlend: entry.sleepBlend,
      stretch: entry.stretch,
      wiggle: entry.wiggle,
      sleepTail: entry.sleepTail,
      happy: entry.happy,
      focus: entry.focus,
      lookX: entry.smoothLookX,
      lookY: entry.smoothLookY,
      blink: blinkProgress,
      jumpLift: 0,
      time: now / 1000,
      phaseOffset: entry.phaseOffset,
    }

    const ok = renderToTarget(entry, pose, theme)
    if (ok && !entry.readySent) {
      entry.readySent = true
      entry.props.onReady?.(true)
    }
  }

  if (needsLiveLoop()) {
    scheduleTick()
  } else {
    lastTick = 0
  }
}

function onPointerMove(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  pointerActive = true
  pointerX = e.clientX
  pointerY = e.clientY
  scheduleTick()
}

function onPointerDown(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  const x = e.clientX
  const y = e.clientY
  const target = e.target as HTMLElement | null
  // Trigger pet reaction if user clicks inside an interactive cat stage or non-button pet surface (like Welcome)
  for (const entry of entries) {
    if (!entry.visible || !entry.props.animations || entry.props.pose === 'sleeping') continue
    const rect = entry.host.getBoundingClientRect()
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      const clickableControl = target?.closest('button, a, input, label, select')
      if (!clickableControl || clickableControl.contains(entry.host)) {
        entry.happyUntil = performance.now() + 920
        scheduleTick()
      }
    }
  }
}

function onPointerLeave() {
  pointerActive = false
  scheduleTick()
}

function onVisibilityChange() {
  if (!document.hidden && needsLiveLoop()) {
    lastTick = 0
    scheduleTick()
  }
}

function onResize() {
  for (const entry of entries) entry.lastRect = undefined
  scheduleTick()
}

function ensureGlobalListeners() {
  if (listenersAttached || typeof window === 'undefined') return
  listenersAttached = true

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  document.addEventListener('pointerleave', onPointerLeave)
  window.addEventListener('blur', onPointerLeave)
  window.addEventListener('resize', onResize, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)

  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (list) => {
        for (const item of list) {
          const host = item.target as HTMLElement
          for (const entry of entries) {
            if (entry.host === host) {
              entry.visible = item.isIntersecting
              entry.lastRect = undefined
            }
          }
        }
        scheduleTick()
      },
      { rootMargin: '80px' },
    )
  }

  if (typeof MutationObserver !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      staticCache.clear()
      for (const entry of entries) entry.lastStaticKey = ''
      scheduleTick()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent'],
    })
  }
}

function maybeTeardownListeners() {
  if (entries.size > 0 || !listenersAttached) return
  listenersAttached = false
  if (rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('pointerleave', onPointerLeave)
  window.removeEventListener('blur', onPointerLeave)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  observer?.disconnect()
  observer = null
  themeObserver?.disconnect()
  themeObserver = null
}

export function registerCatInstance(host: HTMLElement, canvas: HTMLCanvasElement, initialProps: CatInstanceProps) {
  ensureGlobalListeners()

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const entry: CatEntry = {
    host,
    canvas,
    props: initialProps,
    placement: detectPlacement(host),
    inPicker: Boolean(host.closest('.outfits, .modeGrid, .starter-cat')),
    visible: true,
    hovered: false,
    near: 0,
    lookX: 0,
    lookY: 0,
    nextBlinkAt: now + 1400 + Math.random() * 3400,
    blinkUntil: 0,
    happyUntil: initialProps.mood === 'happy' || initialProps.petted ? now + 920 : 0,
    phaseOffset: Math.random() * 20,
    readySent: false,
    lastStaticKey: '',
    sitBlend: initialProps.pose === 'idle' ? 0 : 1,
    sleepBlend: initialProps.pose === 'sleeping' ? 1 : 0,
    stretch: 0,
    wiggle: 0,
    sleepTail: 0,
    happy: 0,
    focus: initialProps.mood === 'focused' ? 1 : 0,
    smoothLookX: 0,
    smoothLookY: 0,
  }

  entries.add(entry)
  observer?.observe(host)

  const hoverTarget = host.closest('button, [role="button"], .today-cat, .profile-avatar, .first-pet') ?? host
  const onEnter = () => {
    entry.hovered = true
    scheduleTick()
  }
  const onLeave = () => {
    entry.hovered = false
    scheduleTick()
  }
  hoverTarget.addEventListener('pointerenter', onEnter)
  hoverTarget.addEventListener('pointerleave', onLeave)

  // Batch the stage and wardrobe into one frame, including static previews.
  scheduleTick()

  return {
    update(nextProps: CatInstanceProps) {
      const prevHappy = entry.props.mood === 'happy' || entry.props.petted
      const nextHappy = nextProps.mood === 'happy' || nextProps.petted
      entry.props = nextProps
      entry.placement = detectPlacement(host)
      if (!prevHappy && nextHappy && nextProps.pose !== 'sleeping') {
        entry.happyUntil = performance.now() + 920
      }
      scheduleTick()
    },
    destroy() {
      hoverTarget.removeEventListener('pointerenter', onEnter)
      hoverTarget.removeEventListener('pointerleave', onLeave)
      observer?.unobserve(host)
      entries.delete(entry)
      maybeTeardownListeners()
    },
  }
}
