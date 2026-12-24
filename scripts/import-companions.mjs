// Optional art pipeline. The game runs from the checked-in output alone.
// node scripts/import-companions.mjs <Collection folder> <gltfpack 1.1.0 cli.js>
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const [, , source, pack] = process.argv
if (!source || !pack) throw new Error('Provide the Collection folder and gltfpack CLI path')
const cats = JSON.parse(readFileSync(join(source, 'Studio/cats.json'), 'utf8').replace(/^\uFEFF/, ''))
mkdirSync('public/companions', { recursive: true })
for (const [name] of cats) {
  for (const state of ['idle', 'rest', 'sleep']) {
    const id = name + '-' + state
    const dest = 'public/companions/' + id
    const svg = readFileSync(join(source, 'Vector', id + '.svg'), 'utf8')
    // Mark the end of the animated head group so accessories follow its tilt.
    const pivot = '<g transform="translate(-256 -198)">'
    const start = svg.indexOf(pivot, svg.indexOf('id="head"'))
    if (start < 0) throw Error('Missing head pivot in ' + id)
    const tags = /<g\b|<\/g>/g
    tags.lastIndex = start
    let depth = 0, end
    do {
      end = tags.exec(svg)
      if (!end) throw Error('Unbalanced groups in ' + id)
      depth += end[0] === '</g>' ? -1 : 1
    } while (depth)
    writeFileSync(dest + '.svg', svg.slice(0, end.index) + '<!--gear-->' + svg.slice(end.index))
    const photo = await loadImage(join(source, 'Renders', id + '.png'))
    const canvas = createCanvas(480, state === 'sleep' ? 320 : 480)
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
    writeFileSync(dest + '.webp', canvas.toBuffer('image/webp', 91))
    execFileSync(process.execPath, [pack, '-i', join(source, 'Models', id + '.glb'),
      '-o', dest + '.glb', '-cc', '-si', '0.28', '-se', '0.003', '-af', '40'])
    console.log(id)
  }
}
