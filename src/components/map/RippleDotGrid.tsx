import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import type { Viewport } from '@xyflow/react'
import { useGame } from '../../store/useGameStore'

export interface RippleOrigin { x: number; y: number; timestamp: number }
type Props = {
  origin?: RippleOrigin
  viewport: Viewport
  host?: HTMLDivElement | null
}

// Project the background onto a receding plane. Cards and drag handles keep
// their original screen coordinates. Only the canvas moves with perspective.
export function RippleDotGrid({ origin, viewport, host }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const draw = useRef(() => {})
  const pulses = useRef<RippleOrigin[]>([])
  const view = useRef(viewport)
  const animations = useGame(s => s.game.profile.animations)
  const reduce = useReducedMotion() || !animations

  useLayoutEffect(() => {
    // Studio fills the parent. On Map the flow is inset between the sidebars.
    const canvas = ref.current, target = host ?? canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !target || !ctx) return
    let frame = 0, ox = 0, oy = 0, w = 0, h = 0
    const request = () => { if (!frame) frame = requestAnimationFrame(paint) }
    const size = () => {
      const rect = canvas.getBoundingClientRect(), area = target.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      ox = area.left - rect.left
      oy = area.top - rect.top
      w = rect.width
      h = rect.height
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      request()
    }
    const paint = (now: number) => {
      frame = 0
      if (!w || !h) return
      const { x, y, zoom } = view.current
      const tx = ox + x, ty = oy + y
      const theme = getComputedStyle(canvas)
      const accent = theme.getPropertyValue('--accent').trim()
      const dark = document.documentElement.dataset.theme === 'Dark'
      const ink = dark ? '#e6e4d9' : '#5f5b50'
      ctx.clearRect(0, 0, w, h)
      const light = ctx.createRadialGradient(w * .5, h * .64, 0, w * .5, h * .64, Math.max(w, h) * .64)
      light.addColorStop(0, 'color-mix(in srgb, ' + accent + ' 7%, transparent)')
      light.addColorStop(.66, 'transparent')
      light.addColorStop(1, dark ? '#00000030' : '#7565480b')
      ctx.fillStyle = light
      ctx.fillRect(0, 0, w, h)

      pulses.current = reduce ? [] : pulses.current.filter(p => now - p.timestamp < 1100)
      const waves = pulses.current.map(p => ({
        x: tx + p.x * zoom, y: ty + p.y * zoom, age: (now - p.timestamp) / 1000,
      }))
      // Bound the number of points on very large, zoomed-out roadmaps.
      const gap = 27 * Math.max(.68, Math.min(1.55, Math.sqrt(zoom)))
      const cx = w / 2
      const parallax = reduce ? 1 : .62
      const shine = new Path2D()
      for (let row = (ty * parallax) % gap - gap; row <= h + gap; row += gap) {
        const t = Math.max(0, Math.min(1, row / h))
        const py = row * (.72 + .28 * t)
        const spread = .71 + .59 * t
        const radius = (.95 + .87 * t) * Math.min(1.24, Math.sqrt(gap / 27))
        const step = gap * spread
        const offset = (cx + ((tx - cx) * parallax) * spread) % step
        const dots = new Path2D()
        for (let px = offset - step; px < w + step; px += step) {
          let intensity = 0, dx = 0, dy = 0
          for (const pulse of waves) {
            const vx = px - pulse.x, vy = py - pulse.y, distance = Math.hypot(vx, vy) || 1
            const delta = distance / zoom - 720 * pulse.age
            const strength = Math.exp(-delta * delta / 11250) * (1 - pulse.age / 1.1)
            if (strength > intensity) {
              intensity = strength
              dx = 6 * strength * vx / distance
              dy = 6 * strength * vy / distance
            }
          }
          const r = radius + intensity * 1.65
          const path = intensity > .14 ? shine : dots
          path.moveTo(px + dx + r, py + dy)
          path.arc(px + dx, py + dy, r, 0, Math.PI * 2)
        }
        ctx.globalAlpha = (dark ? .16 : .13) + .16 * Math.max(0, t)
        ctx.fillStyle = ink
        ctx.fill(dots)
      }
      ctx.globalAlpha = .85
      ctx.fillStyle = accent
      ctx.fill(shine)
      for (const wave of waves) {
        const t = wave.age / .75
        if (t >= 1) continue
        ctx.globalAlpha = .45 * (1 - t)
        ctx.strokeStyle = accent
        ctx.lineWidth = 2
        for (const r of [62, 78]) {
          ctx.beginPath()
          ctx.arc(wave.x, wave.y, r * zoom * (3.2 - 2.8 * (1 - t) ** 3), 0, Math.PI * 2)
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
      if (waves.length) request()
    }
    draw.current = request
    const palette = new MutationObserver(request)
    palette.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] })
    const resize = new ResizeObserver(size)
    resize.observe(canvas)
    resize.observe(target)
    size()
    return () => { palette.disconnect(); resize.disconnect(); cancelAnimationFrame(frame) }
  }, [host, reduce])
  useLayoutEffect(() => { view.current = viewport; draw.current() }, [viewport])
  useLayoutEffect(() => {
    if (origin && !reduce) {
      pulses.current = [...pulses.current.slice(-4), origin]
      draw.current()
    }
  }, [origin, reduce])
  return <canvas ref={ref} aria-hidden className="ripple-canvas" />
}
