import * as THREE from 'three'
import type { Outfit } from '../../store/profile'
import { traits, type Coat } from './poses'

export type CatPlacement = 'stage' | 'welcome' | 'map' | 'portrait' | 'hud' | 'compact'
export interface CatRenderPose {
  sitBlend: number
  sleepBlend: number
  stretch: number
  wiggle: number
  sleepTail: number
  happy: number
  focus: number
  lookX: number
  lookY: number
  blink: number
  jumpLift: number
  time: number
  phaseOffset: number
}
export interface CatThemeConfig {
  dark: boolean
  accentHex: string
  placement: CatPlacement
}

export function resolveAccentHex(name: string | undefined, dark: boolean): string {
  const colors: Record<string, string[]> = {
    Gold: ['#c9a24b', '#f1cb74'],
    Sage: ['#63ab88', '#88d9b0'],
    Blue: ['#6398eb', '#99c3ff'],
    Rose: ['#de7593', '#ffafc4'],
  }
  return (colors[name ?? 'Gold'] ?? colors.Gold)[Number(dark)]
}

const cream = '#fff3df'
const ink = '#312c3b'
const palette = {
  Tuxedo: { fur: ink, trim: '#454053', ear: ink, tail: ink, tip: cream, iris: '#a86a32' },
  Tabby: { fur: '#e1bf99', trim: '#986e50', ear: '#c49b74', tail: '#d5a67b', tip: '#815637', iris: '#8a7839' },
  Panda: { fur: '#fff8ed', trim: ink, ear: ink, tail: ink, tip: cream, iris: '#915d3f' },
  Ginger: { fur: '#ffa23f', trim: '#d66321', ear: '#f5882c', tail: '#f99536', tip: cream, iris: '#b1672c' },
}
const mix = THREE.MathUtils.lerp
const radians = THREE.MathUtils.degToRad
const V = THREE.Vector3
const basic = (color: string) => new THREE.MeshBasicMaterial({ color })
const matte = (color: string) => new THREE.MeshLambertMaterial({ color })

// One continuous velvet surface. A soft rim catches light on the short pile,
// with a faint, object-space variation that stays put as the kitten moves.
function plush(color: string, map: THREE.Texture | null = null) {
  const material = new THREE.MeshLambertMaterial({ color, map })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 coatPos;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncoatPos = position;')
    shader.fragmentShader =
      'varying vec3 coatPos;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      float pile = fract(sin(dot(floor(coatPos * 180.),vec3(41.71,97.5,12.23))) * 1271.33);
      outgoingLight *= 0.96 + 0.08 * pile;
      outgoingLight += vec3(1.,.86,.82) * pow(edge, 2.7) * (.075 + pile * .045);
      #include <opaque_fragment>`,
      )
  }
  return material
}

function texture(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const context = c.getContext('2d')!
  context.scale(size / 512, size / 512)
  draw(context)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Paint the front of the head in face coordinates. The back samples the base coat.
function faceMap(coat: Coat) {
  const p = palette[coat]
  return texture(512, (ctx) => {
    ctx.fillStyle = p.fur
    ctx.fillRect(0, 0, 512, 512)
    const fill = (color: string, d: string) => {
      ctx.fillStyle = color
      ctx.fill(new Path2D(d))
    }
    if (coat === 'Tuxedo') {
      fill(
        cream,
        'M256 190 C235 221 245 274 188 308 C105 357 132 509 256 509 C380 509 407 357 324 308 C268 274 277 221 256 190',
      )
    } else if (coat === 'Panda') {
      fill(ink, 'M0 0 H158 Q222 123 126 163 Q58 187 0 299Z')
      fill(ink, 'M315 0 Q261 88 331 158 C363 197 424 155 512 269 V0Z')
    } else {
      fill(
        cream,
        'M256 233 C231 275 201 307 147 316 C35 337 34 470 256 510 C478 470 477 337 365 316 C311 307 281 275 256 233',
      )
      fill(p.trim, 'M236 0 Q256 252 276 0 M161 0 Q228 232 206 0 M306 0 Q284 232 351 0')
      for (let side = 0; side < 2; side++) {
        ctx.save()
        if (side) {
          ctx.translate(512, 0)
          ctx.scale(-1, 1)
        }
        fill(p.trim, 'M0 213 Q135 265 0 244 M0 278 Q127 286 0 313 M0 346 Q140 303 0 378')
        ctx.restore()
      }
    }
    for (const x of [106, 406]) {
      ctx.save()
      ctx.translate(x, 324)
      ctx.scale(1.6, 1)
      const blush = ctx.createRadialGradient(0, 0, 0, 0, 0, 36)
      blush.addColorStop(0, '#ff8998d9')
      blush.addColorStop(1, '#ff849100')
      ctx.fillStyle = blush
      ctx.fillRect(-38, -38, 76, 76)
      ctx.restore()
    }
  })
}

function skull() {
  const geo = new THREE.SphereGeometry(1, 64, 48)
  const { position: p, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const width = 1 - 0.085 * y + 0.035 * Math.exp(-9 * (y + 0.34) ** 2)
    p.setXYZ(i, 0.72 * x * width, 0.585 * y, 0.57 * z * (1 - 0.075 * y))
    uv.setXY(i, z >= -0.001 ? 0.5 + x * 0.495 : 0.002, z >= -0.001 ? 0.5 + y * 0.5 : 0.995)
  }
  geo.computeVertexNormals()
  return geo
}

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
function group(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
function ball(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const geo = new THREE.SphereGeometry(1, w > 0.3 ? 40 : 22, w > 0.3 ? 28 : 16)
  geo.scale(w, h, d)
  return mesh(parent, geo, mat, x, y, z)
}
function stroke(parent: THREE.Object3D, material: THREE.Material, width: number, ...points: number[][]) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new V(x, y, z)))
  return mesh(parent, new THREE.TubeGeometry(curve, 16, width, 8, false), material)
}
function softTriangle(width: number, height: number, round: number) {
  const shape = new THREE.Shape()
  shape.moveTo(-width, 0)
  shape.quadraticCurveTo(-width * 0.85, height * 0.71, -width * 0.23, height)
  shape.quadraticCurveTo(0, height * 1.15, width * 0.23, height)
  shape.quadraticCurveTo(width * 0.85, height * 0.71, width, 0)
  shape.quadraticCurveTo(0, -height * 0.16, -width, 0)
  return new THREE.ExtrudeGeometry(shape, {
    depth: round,
    bevelSegments: 6,
    bevelSize: round,
    bevelThickness: round,
    curveSegments: 12,
  })
}

function makeCoat(coat: Coat) {
  const p = palette[coat]
  return {
    head: plush('#ffffff', faceMap(coat)),
    fur: plush(p.fur),
    ear: plush(p.ear),
    trim: plush(p.trim),
    tail: plush(p.tail),
    tip: plush(p.tip),
    iris: basic(p.iris),
    line: basic(coat === 'Tuxedo' ? '#f7e8cf' : '#553b33'),
    lid: basic(coat === 'Tuxedo' ? '#ffe9d1' : '#352328'),
    paw: plush(coat === 'Panda' ? ink : cream),
  }
}

export class CatSceneRig {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-1.31, 1.31, 2.095, -0.132, 0.1, 20)
  private readonly root = group(this.scene)
  private readonly body = group(this.root)
  private readonly head = group(this.root)
  private readonly chest = group(this.root)
  private readonly shadow = group(this.scene)
  private readonly collar = group(this.root)
  private readonly glasses = group(this.head)
  private readonly crown = group(this.head)
  private readonly phones = group(this.head)
  private readonly stars = group(this.root)
  private readonly fill = new THREE.HemisphereLight(0xfffbf8, 0xffe6ec, 1.72)
  private readonly key = new THREE.DirectionalLight(0xfff7ed, 1.91)
  private readonly rim = new THREE.DirectionalLight(0xffe5c4, 1.72)
  private readonly wool = plush(cream)
  private readonly pink = matte('#ff9aab')
  private readonly brown = basic('#3a2426')
  private readonly gold = new THREE.MeshStandardMaterial({ color: '#f3ad33', roughness: 0.35, metalness: 0.25 })
  private readonly band = matte('#619b87')
  private readonly materials = new Map<Coat, ReturnType<typeof makeCoat>>()
  private readonly parts: [THREE.Mesh, keyof ReturnType<typeof makeCoat>][] = []
  private readonly sides = [-1, 1]
  private readonly paws = this.sides.map(() => group(this.root))
  private readonly toes = this.paws.map((parent) => group(parent))
  private readonly pads = group(this.paws[1])
  private readonly hips = this.sides.map(() => group(this.root))
  private readonly ears = this.sides.map(() => group(this.head))
  private readonly eyes = this.sides.map(() => group(this.head))
  private readonly pupils = this.eyes.map((parent) => group(parent))
  private readonly lids = this.sides.map(() => group(this.head))
  private readonly tail = group(this.root)
  private readonly tailGeo = new THREE.PlaneGeometry(1, 1, 12, 36)
  private readonly tailMesh: THREE.Mesh
  private hasCollar = false
  private readonly tailPath = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, () => new V()))
  private coat: Coat = 'Tuxedo'
  private current?: ReturnType<typeof makeCoat>
  private appearance = ''
  private small = false

  private paint(m: THREE.Mesh, role: keyof ReturnType<typeof makeCoat>) {
    this.parts.push([m, role])
    return m
  }

  constructor() {
    this.camera.position.set(0, 0.57, 6)
    this.camera.lookAt(0, 0, 0)
    this.key.position.set(-3, 4, 3.6)
    this.rim.position.set(2.5, 3, -3)
    this.scene.add(this.fill, this.key, this.rim)
    const shade = texture(128, (ctx) => {
      const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256)
      g.addColorStop(0, '#27121bd9')
      g.addColorStop(0.58, '#28111d80')
      g.addColorStop(1, '#24152100')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 512, 512)
    })
    const plane = mesh(
      this.shadow,
      new THREE.PlaneGeometry(2.07, 1.46),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: shade,
        opacity: 0.44,
        depthWrite: false,
      }),
    )
    plane.rotation.x = -1.2
    plane.position.set(0, 0.025, -0.04)

    // A short pear-shaped body and a bib nestled behind the chin.
    this.paint(ball(this.body, this.wool, 0, 0, 0, 0.53, 0.59, 0.49), 'fur')
    ball(this.chest, this.wool, 0, 0, 0, 0.305, 0.34, 0.19)
    this.paint(mesh(this.head, skull(), this.wool), 'head')
    const gleam = basic('#fffefa')
    const espresso = basic('#211a20')
    const highlight = basic('#ffdfb9')
    for (const [i, side] of this.sides.entries()) {
      const ear = this.ears[i]
      ear.position.set(side * 0.418, 0.265, -0.075)
      this.paint(mesh(ear, softTriangle(0.192, 0.375, 0.057), this.wool), 'ear')
      mesh(ear, softTriangle(0.126, 0.263, 0.025), this.pink, 0, 0.059, 0.107)
      ball(ear, matte('#ffc0b8'), 0, 0.135, 0.16, 0.092, 0.06, 0.014)

      // A dark iris, warm lower crescent, inset pupil and fixed window reflections.
      const eye = this.eyes[i]
      eye.position.set(side * 0.279, -0.046, 0.52)
      eye.rotation.y = side * 0.315
      const pupil = this.pupils[i]
      ball(eye, matte('#fff2db'), 0, 0, -0.011, 0.162, 0.179, 0.055)
      ball(eye, espresso, 0, 0.002, 0.002, 0.153, 0.169, 0.064)
      this.paint(ball(eye, espresso, 0, -0.01, 0.018, 0.139, 0.147, 0.062), 'iris')
      ball(pupil, espresso, 0, 0.009, 0.042, 0.129, 0.129, 0.057)
      ball(eye, gleam, -0.051, 0.071, 0.098, 0.044, 0.043, 0.016)
      ball(eye, gleam, 0.052, 0.01, 0.104, 0.019, 0.019, 0.009)
      ball(eye, highlight, 0.062, -0.102, 0.072, 0.021, 0.011, 0.006)
      const lid = this.lids[i]
      lid.position.copy(eye.position)
      lid.rotation.y = eye.rotation.y
      this.paint(
        stroke(lid, this.brown, 0.019, [-0.117, 0.015, 0.019], [0, -0.032, 0.049], [0.117, 0.015, 0.019]),
        'lid',
      )
      for (const [a, b] of [
        [-0.13, 0.005],
        [-0.19, -0.095],
      ]) {
        this.paint(
          stroke(
            this.head,
            this.brown,
            0.0065,
            [side * 0.46, a, 0.446],
            [side * 0.649, a + b * 0.48, 0.392],
            [side * 0.806, a + b, 0.315],
          ),
          'line',
        )
      }

      const hip = this.hips[i]
      this.paint(ball(hip, this.wool, 0, 0, 0, 0.246, 0.28, 0.255), 'fur')
      this.paint(ball(hip, this.wool, 0, -0.16, 0.157, 0.174, 0.116, 0.166), 'paw')
      const paw = this.paws[i]
      this.paint(ball(paw, this.wool, 0, 0.155, -0.072, 0.145, 0.242, 0.151), 'fur')
      this.paint(ball(paw, this.wool, 0, 0, 0, 0.161, 0.137, 0.182), 'paw')
      for (const x of [-0.048, 0.048]) {
        ball(this.toes[i], matte('#e1ac91'), x, -0.027, 0.172, 0.007, 0.033, 0.006)
      }
    }
    // Ginger turns one paw outward in the idle pose.
    this.pads.rotation.x = 0.48
    const pad = matte('#f57983')
    ball(this.pads, pad, 0, -0.036, 0.157, 0.057, 0.047, 0.022)
    for (const x of [-0.067, 0, 0.067]) {
      ball(this.pads, pad, x, x === 0 ? 0.063 : 0.041, x === 0 ? 0.174 : 0.159, 0.026, 0.031, 0.019)
    }
    // The mouth follows the curved muzzle, leaving the eyes unobstructed.
    const nose = mesh(this.head, softTriangle(0.047, 0.032, 0.014), matte('#da646c'), 0, -0.135, 0.584)
    nose.rotation.z = Math.PI
    ball(this.head, gleam, -0.017, -0.133, 0.614, 0.011, 0.006, 0.006)
    for (const s of this.sides) {
      stroke(
        this.head,
        this.brown,
        0.011,
        [0, -0.17, 0.574],
        [0, -0.193, 0.565],
        [s * 0.057, -0.224, 0.551],
        [s * 0.112, -0.203, 0.54],
      )
    }
    // The tail bends as one continuous tube. Its material bands follow the curve.
    this.tailGeo.clearGroups()
    for (let i = 0; i < 6; i++) this.tailGeo.addGroup(i * 432, 432, i === 5 ? 2 : i === 2 || i === 4 ? 1 : 0)
    this.tailMesh = new THREE.Mesh(this.tailGeo, [this.wool, this.wool, this.wool])
    this.tailMesh.frustumCulled = false
    this.tail.add(this.tailMesh)
    this.paint(ball(this.tail, this.wool, 0, 0, 0, 0.099, 0.099, 0.099), 'tip')
    this.makeAccessories()
  }
  private makeAccessories() {
    const ring = mesh(this.collar, new THREE.TorusGeometry(0.373, 0.053, 10, 36), this.band)
    ring.rotation.x = Math.PI / 2
    ring.scale.y = 1.29
    ball(this.collar, this.gold, 0, -0.085, 0.52, 0.086, 0.09, 0.085)
    ball(this.collar, this.brown, 0, -0.119, 0.6, 0.015, 0.017, 0.009)
    ball(this.collar, basic('#ffeeb1'), -0.025, -0.05, 0.597, 0.018, 0.014, 0.008)
    const copper = matte('#b56a2f')
    const blue = matte('#514d79')
    for (const s of this.sides) {
      const frame = mesh(
        this.glasses,
        new THREE.TorusGeometry(0.209, 0.019, 10, 42),
        copper,
        s * 0.282,
        -0.04,
        0.647,
      )
      frame.rotation.y = s * 0.28
      ball(this.phones, blue, s * 0.737, -0.037, 0, 0.105, 0.219, 0.161)
      ball(this.phones, matte('#b3a0e7'), s * 0.775, -0.033, 0.07, 0.083, 0.153, 0.117)
      ball(this.crown, this.gold, s * 0.139, 0.167, 0, 0.032, 0.032, 0.032)
    }
    stroke(this.glasses, copper, 0.018, [-0.08, -0.03, 0.706], [0, -0.002, 0.719], [0.08, -0.03, 0.706])
    stroke(
      this.phones,
      blue,
      0.039,
      [-0.74, 0, 0],
      [-0.55, 0.466, 0],
      [0, 0.625, 0],
      [0.55, 0.466, 0],
      [0.74, 0, 0],
    )
    this.crown.position.set(0, 0.55, 0.13)
    this.crown.rotation.z = -0.09
    mesh(this.crown, new THREE.CylinderGeometry(0.156, 0.138, 0.093, 22), this.gold)
    for (let i = -1; i <= 1; i++) {
      const point = mesh(this.crown, softTriangle(0.047, 0.113, 0.009), this.gold, i * 0.099, 0.029, 0.079)
      point.rotation.z = -i * 0.3
    }
    ball(this.crown, matte('#ed627f'), 0, 0.016, 0.154, 0.036, 0.041, 0.019)
    for (let i = 0; i < 4; i++) {
      mesh(this.stars, new THREE.OctahedronGeometry(0.078), basic(i % 2 ? '#fff1b5' : '#ffbd39'))
    }
  }

  applyAppearance(coat: Coat, outfit: Outfit | undefined, theme: CatThemeConfig) {
    this.coat = coat
    if (!this.materials.has(coat)) this.materials.set(coat, makeCoat(coat))
    const colors = this.materials.get(coat)!
    if (this.current !== colors) {
      this.current = colors
      this.tailMesh.material = [
        colors.tail,
        coat === 'Tuxedo' || coat === 'Panda' ? colors.tail : colors.trim,
        colors.tip,
      ]
      for (const [part, role] of this.parts) part.material = colors[role]
    }
    const small = theme.placement === 'hud' || theme.placement === 'map' || theme.placement === 'compact'
    this.small = small
    const key = [theme.dark, theme.accentHex, small, coat, outfit?.collar, outfit?.accessory, outfit?.effect].join(
      '|',
    )
    if (key === this.appearance) return
    this.appearance = key
    this.glasses.visible = outfit?.accessory === 'Glasses'
    this.crown.visible = outfit?.accessory === 'Crown'
    this.phones.visible = outfit?.accessory === 'Headphones'
    this.stars.visible = outfit?.effect === 'Stardust'
    this.hasCollar = !!outfit && outfit.collar !== 'No collar'
    this.band.color.set(
      outfit?.collar === 'Rose' ? '#f77f99' : outfit?.collar === 'Sunbell' ? '#ec9223' : '#5bb895',
    )
    const dark = theme.dark
    this.fill.intensity = dark ? 1.95 : 1.7
    this.rim.color.set(theme.accentHex).lerp(new THREE.Color('#ffffff'), 0.7)
    this.rim.intensity = dark ? 2.4 : 1.55
    this.key.intensity = coat === 'Panda' ? 1.65 : 2.02
  }

  private bendTail(rest: number, sleep: number, t: number, stir: number) {
    const { side } = traits[this.coat]
    const tabby = this.coat === 'Tabby',
      panda = this.coat === 'Panda',
      ginger = this.coat === 'Ginger'
    const sway = Math.sin(t * 1.9) * (0.092 + stir * 0.12) * (1 - 0.83 * sleep)
    const height = panda ? 0.72 : tabby ? 0.54 : ginger ? 1.18 : 1.02
    const set = (
      i: number,
      x: number,
      y: number,
      z: number,
      rx: number,
      ry: number,
      rz: number,
      sx: number,
      sy: number,
      sz: number,
    ) => {
      this.tailPath.points[i].set(
        side * mix(mix(x, rx, rest), sx, sleep),
        mix(mix(y, ry, rest), sy, sleep),
        mix(mix(z, rz, rest), sz, sleep),
      )
    }
    set(0, 0.31, 0.23, -0.24, 0.48, 0.24, -0.19, 0.58, 0.27, -0.19)
    set(1, 0.61, 0.23, -0.21, 0.76, 0.23, -0.1, 0.885, 0.23, -0.06)
    set(2, 0.815, 0.34, -0.11, 0.91, 0.217, 0.105, 1.005, 0.187, 0.23)
    set(3, 0.88, 0.35 + height * 0.18, 0.02, 0.965, 0.15, 0.34, 0.86, 0.144, 0.55)
    set(4, 0.86 + sway * 0.48, height * 0.83, 0.062, 0.81, 0.135, 0.58, 0.51, 0.14, 0.74)
    const tipY = 0.13 + stir * 0.068 + 0.035 * Math.sin(t * 2.3)
    set(
      5,
      (ginger ? 0.747 : 1.018) + sway,
      height + 0.035 * Math.cos(t * 2.6),
      0.16,
      (panda ? 0.29 : 0.52) + sway,
      tipY + 0.04,
      0.636,
      (tabby ? -0.26 : panda ? -0.16 : 0.02) + sway,
      tipY,
      0.809,
    )

    // Parallel transport along the centerline keeps successive rings connected.
    const pt = new V(),
      tan = new V(),
      u = new V(0, 1, 0),
      v = new V()
    const count = 36
    for (let ring = 0; ring <= count; ring++) {
      this.tailPath.getPoint(ring / count, pt)
      this.tailPath.getTangent(ring / count, tan)
      v.crossVectors(tan, u).normalize()
      u.crossVectors(v, tan).normalize()
      const radius = 0.12 - (0.021 * ring) / count
      for (let k = 0; k <= 12; k++) {
        const angle = (k * Math.PI) / 6
        const a = Math.cos(angle),
          b = -Math.sin(angle)
        const nx = u.x * a + v.x * b,
          ny = u.y * a + v.y * b,
          nz = u.z * a + v.z * b
        const j = ring * 13 + k
        this.tailGeo.attributes.normal.setXYZ(j, nx, ny, nz)
        this.tailGeo.attributes.position.setXYZ(j, pt.x + nx * radius, pt.y + ny * radius, pt.z + nz * radius)
      }
    }
    this.tailGeo.attributes.position.needsUpdate = true
    this.tailGeo.attributes.normal.needsUpdate = true
    this.tail.children[1].position.copy(pt)
  }

  applyPose(pose: CatRenderPose) {
    const style = traits[this.coat]
    const { side } = style
    const rest = pose.sitBlend,
      sleep = pose.sleepBlend
    const joy = pose.happy * (1 - sleep)
    const reach = pose.stretch * (1 - rest)
    const t = (pose.time + pose.phaseOffset) * style.rhythm
    const breath = Math.sin(t * (1.66 - sleep * 0.39))
    const play = Math.sin(t * 8) * pose.wiggle * (1 - sleep)
    const lift = 0.113 * Math.sin(Math.PI * joy) + 0.13 * pose.jumpLift
    const aim = (1 - sleep) * (1 - 0.57 * pose.focus)
    const blink = Math.max(0, 1 - pose.blink)
    this.root.position.y = lift
    this.root.rotation.y = 0.055 * side + pose.lookX * 0.07 * aim
    this.root.scale.setScalar((this.small ? 1.016 : 1) - 0.04 * joy)
    this.shadow.scale.set(0.94 + rest * 0.25 - lift, 0.77 + rest * 0.28 - lift, 1)
    this.shadow.position.y = 0.008 + rest * 0.01
    this.body.position.set(
      side * (rest * 0.17 + sleep * 0.226) + play * 0.025,
      0.624 - rest * 0.227 + breath * 0.007,
      -0.09,
    )
    this.body.scale.set(
      1 + 0.21 * rest + 0.025 * sleep,
      1 - rest * 0.35 + breath * 0.019 + reach * 0.058,
      1 + rest * 0.104,
    )
    this.chest.position.set(side * rest * 0.13, 0.55 - rest * 0.21, 0.303)
    this.chest.scale.y = 1 + breath * 0.02 - rest * 0.35
    this.head.position.set(
      -side * (rest * 0.188 + sleep * 0.16) + aim * pose.lookX * 0.048,
      1.268 - rest * 0.42 - sleep * 0.122 + reach * 0.06 + breath * 0.012 + joy * 0.023,
      0.166 + rest * 0.176,
    )
    const angle = mix(mix(style.tilt, style.rest, rest), style.sleep, sleep)
    this.head.rotation.set(
      0.003 - aim * pose.lookY * 0.215 + sleep * 0.115 + 0.031 * Math.sin(t * 1.03) - joy * 0.097,
      -side * 0.119 + aim * pose.lookX * 0.38 + side * sleep * 0.28,
      radians(angle) - aim * pose.lookX * 0.088 + play * 0.075,
    )
    this.head.scale.setScalar(1 - sleep * 0.072)
    this.collar.position.set(this.head.position.x * 0.86, 0.705 - rest * 0.476, 0.111 + rest * 0.116)
    this.collar.rotation.z = this.head.rotation.z * 0.35
    this.collar.scale.setScalar(1 - 0.28 * rest)
    this.collar.visible = this.hasCollar && sleep < 0.65
    this.pads.visible = this.coat === 'Ginger' && rest < 0.28
    this.toes[1].visible = !this.pads.visible
    for (const [i, s] of this.sides.entries()) {
      const front = this.paws[i],
        hip = this.hips[i],
        ear = this.ears[i]
      const leg = style.paw === s ? 1 : 0
      const pawUp = leg * (1 - rest) * (this.coat === 'Ginger' ? 0.24 : 0.04)
      front.position.set(
        s * (0.176 + 0.042 * rest - 0.075 * sleep) - side * (rest * 0.176 + sleep * 0.19) + s * pawUp * 0.9,
        0.139 + pawUp + joy * 0.117 + play * s * 0.025,
        0.475 + 0.17 * rest + leg * 0.115 * (1 - sleep) + sleep * 0.018,
      )
      front.rotation.x = -rest * 0.4 + 0.15 * sleep - pawUp * 2
      front.rotation.z = -s * (0.1 + pawUp * 0.75 + rest * 0.14)
      front.scale.set(1 + 0.06 * sleep, 1 - 0.03 * sleep, 1 + 0.1 * rest)
      hip.position.set(
        s * (0.395 - 0.077 * rest) + side * (rest * 0.24 + sleep * 0.228),
        0.277,
        0.004 - rest * 0.014,
      )
      hip.scale.set(1 + 0.22 * rest, 1 + rest * 0.098, 1)
      ear.rotation.z =
        -s * (0.365 + radians(style.ear) - reach * 0.18 - joy * 0.13 + sleep * 0.22) +
        0.041 * Math.sin(i + t * 1.73)
      ear.rotation.x = -0.16 + 0.08 * sleep + 0.044 * Math.cos(t * 2.5 + i)
      const lid = this.lids[i],
        eye = this.eyes[i]
      lid.visible = sleep > 0.51 || joy > 0.35 || blink < 0.155
      lid.scale.y = joy > 0.35 ? -1 : 1
      eye.visible = !lid.visible
      eye.scale.y = blink * (1 - 0.12 * rest - 0.085 * pose.focus)
      this.pupils[i].position.set(aim * pose.lookX * 0.018, aim * pose.lookY * 0.019, 0)
    }
    this.bendTail(rest, sleep, t, pose.sleepTail + pose.wiggle + joy)
    if (this.stars.visible) {
      this.stars.children.forEach((star, i) => {
        const phase = t * 0.92 + i * 1.57
        const radius = 0.78 + 0.18 * Math.sin(phase * 3)
        star.position.set(
          (i % 2 ? 1 : -1) * (0.948 + 0.086 * Math.sin(phase)),
          0.46 + i * 0.419 + 0.083 * Math.cos(phase),
          0.63,
        )
        star.rotation.y = phase
        star.scale.set(0.78 * radius, 1.34 * radius, 0.78 * radius)
      })
    }
  }

  dispose() {
    const materials = new Set<THREE.Material>()
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose()
        for (const m of [obj.material].flat()) materials.add(m)
      }
    })
    for (const coat of this.materials.values()) Object.values(coat).forEach((m) => materials.add(m))
    materials.forEach((m) => {
      if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose()
      m.dispose()
    })
    this.materials.clear()
  }
}
