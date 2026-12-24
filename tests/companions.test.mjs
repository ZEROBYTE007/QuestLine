import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildSync } from 'esbuild'

const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export { companions } from './src/data/companions'
      export { wardrobe, newProfile, equip } from './src/store/profile'
      export { dressDrawing } from './src/components/cat/CompanionPicture'
      export { parseCompanion } from './src/components/cat/companionModel'
      export { companionAsset } from './src/components/cat/companionAssets'
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', jsx: 'automatic', format: 'cjs', write: false,
})
const mod = { exports: {} }
new Function('module','require',outputFiles[0].text)(mod, createRequire(import.meta.url))
const { companions, wardrobe, equip, newProfile, dressDrawing, parseCompanion, companionAsset } = mod.exports

test('All ten companions equip without spending gold or altering the rest of the outfit', () => {
  assert.deepEqual(companions, ['Honey','Pebble','Tux','Mocha','Lumi','Maple','Onyx','Mist','Momo','Pip'])
  assert.deepEqual(wardrobe.filter(i => i.slot === 'coat').map(i => i.name), companions)
  const p = newProfile()
  p.catName = 'Biscuit'
  p.outfit.collar = 'Sage'
  for (const name of companions) {
    const item = wardrobe.find(i => i.name === name)
    assert.deepEqual(item, { name, slot: 'coat', price: 0 })
    assert.deepEqual(equip(p, item), { ...p, outfit: { ...p.outfit, coat: name } })
  }
})

for (const name of companions) {
  test(name + ' has three real model clips, matching vector loops and still portraits', async () => {
    for (const [pose, seconds] of [['idle', 4], ['resting', 5], ['sleeping', 6]]) {
      const asset = format => readFileSync('public/' + companionAsset(name, pose, format))
      const svg = asset('svg').toString()
      const moving = dressDrawing(svg, true, 'Rose', 'Glasses')
      assert.ok(moving.includes('#f989a5') && moving.includes('#945428'))
      assert.ok(moving.includes('dur="' + seconds + 's"'))
      assert.match(moving, /<animateTransform /)
      assert.doesNotMatch(dressDrawing(svg, false), /animateTransform|NaN|undefined/)
      assert.equal(asset('webp').toString('ascii', 8, 12), 'WEBP')
      const glb = asset('glb')
      const model = await parseCompanion(name, pose, glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length))
      function frame(time) {
        const transforms = []
        model.render({ render(scene) {
          scene.updateMatrixWorld(true)
          scene.traverse(node => {
            if (node.isMesh) transforms.push(...node.matrixWorld.elements)
          })
        } }, time)
        assert.ok(transforms.length && transforms.every(Number.isFinite))
        return transforms
      }
      try {
        const first = frame(0)
        assert.notDeepEqual(frame(.81), first)
        assert.deepEqual(frame(seconds), first)
      } finally {
        model.dispose()
      }
    }
  })
}
