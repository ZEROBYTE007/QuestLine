import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { companions, type Companion } from '../../data/companions'
import type { Outfit } from '../../store/profile'
import { companionAsset } from './companionAssets'
import type { CatPose } from './poses'

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const radians = T.MathUtils.degToRad

// Orthographic camera settings from the art previews, in roster order.
// Use a square crop for upright poses and the wider original crop during sleep.
function cameraFor(name: Companion, pose: CatPose) {
  const index = companions.indexOf(name)
  const right = index % 2 === 1
  const sleeping = pose === 'sleeping'
  const [width, angle, elevation, y, x] = sleeping ? [6.471, 0, 10.4, 1.354, right ? -.22 : .22]
    : pose === 'resting' ? name === 'Pip' ? [5.83, 5, 12, 1.732, .018]
      : name === 'Momo' ? [5, -4, 12, 1.641, 0]
      : right ? [5.44, 0, 10, 1.612, name === 'Maple' ? .093 : 0] : [5.383, -4, 12, 1.641, 0]
    : index >= 8 ? [5.41, right ? 6 : -6, 6.8, 2.2, 0]
    : [[5.763, 5.815, 5.39, 5.872, 5.365, 5.97, 5.77, 5.291][index], 0, 5.4,
        name === 'Maple' ? 1.991 : 2.22, name === 'Honey' ? .126 : name === 'Maple' ? -.013 : 0]
  const w = width * .512
  const h = w * (sleeping ? .85 : 1)
  const camera = new T.OrthographicCamera(-h / .85, h / .85, h, -h, .1, 70)
  const alt = radians(elevation)
  return (turn: number) => {
    const theta = radians(angle) + turn
    camera.position.set(x + 16 * Math.sin(theta) * Math.cos(alt), y + 16 * Math.sin(alt), 16 * Math.cos(theta) * Math.cos(alt))
    camera.lookAt(x, y, 0)
    return camera
  }
}

function studioLights(world: T.Scene) {
  world.add(new T.HemisphereLight(0xfff9f5, 0xffe5ee, 1.30))
  for (const [color, power, x, y, z] of [
    [0xffe6cd, 1.98, -4, 7, 5], [0xdee9ff, .85, 5, 4, 4],
    [0xfff3d3, 2.17, 1, 5, -4], [0xffeffc, .27, 0, -3, 4],
  ]) {
    const light = new T.DirectionalLight(color, power)
    light.position.set(x, y, z)
    world.add(light)
  }
}

// Local head coordinates keep purchases attached during blinks, yawns and naps.
function accessories(head: T.Object3D) {
  const gold = new T.MeshStandardMaterial({ color: 0xffbb38, metalness: .35, roughness: .35 })
  const purple = new T.MeshStandardMaterial({ color: 0x927ac1 })
  const band = new T.MeshStandardMaterial()
  function part(group: T.Group, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }
  const glasses = new T.Group(), phones = new T.Group(), crown = new T.Group(), collar = new T.Group()
  head.add(glasses, phones, crown, collar)
  for (const side of [-1, 1]) {
    part(glasses, new T.TorusGeometry(.51, .043, 8, 36), gold, side * .64, .13, 1.32)
    part(phones, new T.SphereGeometry(.33, 18, 14), purple, side * 1.51, .08, .38).scale.set(.68, 1.36, 1)
  }
  part(glasses, new T.BoxGeometry(.31, .075, .07), gold, 0, .13, 1.32)
  part(phones, new T.TorusGeometry(1.53, .074, 8, 36, Math.PI), purple, 0, .09, .36).scale.y = .82
  const points = [[-.32, 0],[-.4, .4],[-.18, .25],[0, .5],[.18, .25],[.4, .4],[.32, 0]]
  const shape = new T.Shape(points.map(([x,y]) => new T.Vector2(x,y)))
  part(crown, new T.ExtrudeGeometry(shape, {depth:.1,bevelSize:.02,bevelThickness:.02,bevelSegments:2}), gold, 0, 1.04, .68)
  part(crown, new T.SphereGeometry(.07, 12, 8), purple, 0, 1.19, .8)
  part(collar, new T.TorusGeometry(.7, .09, 10, 32), band, 0, -1.12, .06).rotation.x = Math.PI / 2
  const bell = part(collar, new T.SphereGeometry(.14, 16, 12), gold, 0, -1.26, .81)
  return (outfit?: Outfit) => {
    glasses.visible = outfit?.accessory === 'Glasses'
    phones.visible = outfit?.accessory === 'Headphones'
    crown.visible = outfit?.accessory === 'Crown'
    const ribbon = outfit?.collar
    collar.visible = ribbon === 'Rose' || ribbon === 'Sage' || ribbon === 'Sunbell'
    band.color.setHex(ribbon === 'Rose' ? 0xf989a5 : ribbon === 'Sage' ? 0x7cc6aa : 0xee9237)
    bell.visible = ribbon === 'Sunbell'
  }
}

export async function parseCompanion(name: Companion, pose: CatPose, data: ArrayBuffer) {
  const { scene, animations } = await loader.parseAsync(data, '')
  const head = scene.getObjectByProperty('name', '01_•_Head_•_nod_and_tilt')
  if (!head || !animations[0]) throw Error('Incomplete companion model')
  const camera = cameraFor(name, pose)
  const world = new T.Scene()
  world.add(scene)
  studioLights(world)
  const dress = accessories(head)
  const mixer = new T.AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  return {
    render(renderer: T.WebGLRenderer, seconds: number, outfit?: Outfit, turn = 0) {
      dress(outfit)
      mixer.setTime(seconds % animations[0].duration)
      renderer.render(world, camera(turn))
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(scene)
      scene.traverse(object => {
        if (!(object instanceof T.Mesh)) return
        object.geometry.dispose()
        for (const material of [object.material].flat()) material.dispose()
      })
    },
  }
}

export type CompanionModel = Awaited<ReturnType<typeof parseCompanion>>
type Loaded = { users: number; model: Promise<CompanionModel> }
const cache = new Map<string, Loaded>()

// Share the model across HUD, map and studio. Keep only a few unused poses warm.
export function acquireCompanion(name: Companion, pose: CatPose) {
  const id = name + '/' + pose
  let slot = cache.get(id)
  if (!slot) {
    const model = fetch(companionAsset(name, pose, 'glb')).then(async response => {
      if (!response.ok) throw Error('Missing companion model')
      return parseCompanion(name, pose, await response.arrayBuffer())
    })
    slot = { users: 0, model }
    model.catch(() => { if (cache.get(id) === slot) cache.delete(id) })
  }
  cache.delete(id)
  cache.set(id, slot)
  slot.users++
  const active = slot
  return {
    model: active.model,
    release() {
      active.users--
      for (const [key, item] of cache) {
        if (cache.size <= 5) break
        if (!item.users) {
          cache.delete(key)
          void item.model.then(model => model.dispose(), () => {})
        }
      }
    },
  }
}
