// Generate transparent header and platform icons from the gallery paw.
import { readFileSync, writeFileSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const svg = readFileSync('public/icon.svg', 'utf8').replace(/<style>.*<\/style>/, '')
for (const [file, size, bg] of [
  ['face', 160], ['192', 192, '#fffaf3'], ['512', 512, '#fffaf3'],
  ['apple-icon', 180, '#fffaf3'], ['icon-light-32x32', 32], ['icon-dark-32x32', 32],
]) {
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (bg) {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, size, size)
  }
  const pad = bg ? Math.round(size * 0.115) : 0
  const source = svg.replaceAll('="54"', '="' + (size - pad * 2) + '"')
  const icon = await loadImage(Buffer.from(file.startsWith('icon-dark') ? source.replace('#352532', '#fffaf3') : source))
  ctx.drawImage(icon, pad, pad)
  writeFileSync('public/' + file + '.png', canvas.toBuffer('image/png'))
}
