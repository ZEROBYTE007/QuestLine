// All coordinates are in the rendered page's coordinate system, including rotated pages.
export const rowOrder = (a, b) => a.y - b.y || a.x - b.x
export function ordered(items) {
  const rows = []
  for (const t of [...items].sort(rowOrder)) {
    let r = rows.at(-1)
    if (!r || t.y - r[0].y > Math.max(3, 0.42 * t.h)) rows.push((r = []))
    r.push(t)
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x))
}
export async function extractPage(pdf, page, canvas, pageNo) {
  const normal = page.getViewport({ scale: 1 })
  const scale = Math.min(
    1320 / normal.width,
    Math.sqrt(8200000 / (normal.width * normal.height)),
    8000 / Math.max(normal.width, normal.height),
  )
  if (!Number.isFinite(scale) || scale <= 0) throw Error('Invalid page dimensions.')
  const viewport = page.getViewport({ scale })
  const W = (canvas.width = Math.ceil(viewport.width)),
    H = (canvas.height = Math.ceil(viewport.height))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const content = await page.getTextContent()
  if (content.items.length > 45000)
    throw Error('Too many text fragments. Try a smaller selection of pages.')
  const annotations = (await page.getAnnotations())
    .filter((a) => /^https?:\/\//i.test(a.url) && a.rect)
    .slice(0, 5501)
    .map((a) => {
      const [x, y, x2, y2] = viewport.convertToViewportRectangle(a.rect)
      return {
        x: Math.min(x, x2),
        y: Math.min(y, y2),
        w: Math.abs(x - x2),
        h: Math.abs(y - y2),
        url: a.url,
      }
    })
  if(annotations.length>5500)throw Error('Too many links. Select a smaller PDF.')
  const runs = []
  for (const item of content.items) {
    if (!item.str?.trim()) continue
    const [, , c, d, x, base] = pdf.Util.transform(viewport.transform, item.transform)
    const h = Math.hypot(c, d),
      w = item.width * scale
    if (!h || !Number.isFinite(x + base + h + w)) continue
    const y = base - 0.79 * h
    const links = annotations.filter((a) => x + w > a.x && x < a.x + a.w && y + h > a.y && y < a.y + a.h)
    for (const link of links) link.matched=true
    runs.push({ urls:links.map(l=>l.url), text: item.str.replace(/\s+/gu, ' ').trim(), x, y, w, h, url: links[0]?.url })
  }
  const lines = []
  for (const item of ordered(runs)) {
    const prev = lines.at(-1)
    const gap = prev ? item.x - prev.x - prev.w : Infinity
    if (
      prev &&
      Math.abs(prev.y - item.y) < item.h * 0.38 &&
      gap > -item.h * 0.22 &&
      gap < item.h * 0.85
    ) {
      prev.text += (gap > 0.14 * item.h ? ' ' : '') + item.text
      prev.w = item.x + item.w - prev.x
      prev.url ||= item.url
      prev.urls=[...new Set([...prev.urls,...item.urls])]
    } else lines.push({ ...item })
  }
  await page.render({ canvas, canvasContext: ctx, viewport, background: 'white' }).promise
  const pix = ctx.getImageData(0, 0, W, H).data
  const diagram = detectDiagram(pix, W, H, lines)
  const unlinked=annotations.filter(a=>!a.matched).map(a=>({...a,text:a.url}))
  return { page: pageNo, W, H, lines, diagram, unlinked }
}

// Group flat fills, then trace connector pixels. No dependence on particular topic names.
function detectDiagram(pix, W, H, lines) {
  const label = new Uint8Array(W * H)
  let yellow = 0, tinted = 0
  for (let k = 0, i = 0; k < label.length; k++, i += 4) {
    const r = pix[i],
      g = pix[i + 1],
      b = pix[i + 2]
    if(Math.min(r,g,b)>105&&Math.max(r,g,b)-Math.min(r,g,b)>18)tinted++
    if (r > 228 && g > 220 && b < 85) {
      label[k] = 1
      yellow++
    } else if (r > 230 && g > 200 && g < 248 && b > 97 && b < 200) label[k] = 2
    else if (r < 95 && g < 70 && b > 174 && b - r > 100) label[k] = 7
    else if (b > 175 && r < 165 && b - r > 70 && g > 65 && b - g > 34) label[k] = 3
    else if(Math.min(r,g,b)>105&&Math.max(r,g,b)-Math.min(r,g,b)>18)label[k]=8
    else if (r < 38 && g < 38 && b < 38) label[k] = 6
    else if (r === g && g === b && ((r >= 239 && r <= 247) || (r >= 30 && r <= 60))) label[k] = 4
  }
  const generic=yellow<350
  if ((generic && tinted<3500) || lines.length < 2) return null
  const queue = new Int32Array(W * H),
    boxes = [],
    wires = [],
    dots = [],
    frames = []
  for (let k = 0; k < label.length; k++) {
    const c = label[k]
    if (!c) continue
    let left = W,
      right = 0,
      top = H,
      bottom = 0,
      end = 1
    queue[0] = k
    label[k] = 0
    for (let j = 0; j < end; j++) {
      const n = queue[j],
        x = n % W,
        y = (n / W) | 0
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
      for (const z of [n - 1, n + 1, n - W, n + W]) {
        if (label[z] === c) {
          queue[end++] = z
          label[z] = 0
        }
      }
    }
    const w = right - left + 1,
      h = bottom - top + 1
    if(!generic&&c===8)continue
    if (c === 6) {
      if(generic && Math.max(h,w)>45 && end<18000 && dots.length<12000)
        dots.push({x:left,y:top,w,h,points:queue.slice(0,end)})
      if (h > 42 && w > 55 && w < W * 0.58 && end > 1.5 * (w + h) && frames.length < 500)
        frames.push({ x: left, y: top, w, h })
      continue
    }
    if (c === 3) {
      if (end > 3 && end < 18000 && dots.length < 12000)
        dots.push({ x: left, y: top, w, h, points: queue.slice(0, end) })
      continue
    }
    if (w < 24 || h < 10 || end < w * h * 0.42 || w < h * 0.7 || h > H * 0.16 || boxes.length >= 1200)
      continue
    const inside = lines.filter(
      (t) =>
        t.x + t.w / 2 >= left - 2 &&
        t.x + t.w / 2 <= right + 2 &&
        t.y + t.h / 2 >= top - 2 &&
        t.y + t.h / 2 <= bottom + 2,
    )
    if (!inside.length) continue
    const text = inside.map((t) => t.text).join(' ')
    if (
      (c === 4 || c === 7) &&
      /^(visit |continue |have a look|keep learning|find .*roadmap)/i.test(text)
    )
      continue
    if (c === 4 && !/check\s*point|milestone|project|challenge/i.test(text) && pix[4 * k] < 100) continue
    boxes.push({ x: left, y: top, w, h, text, url: inside.find((t) => t.url)?.url, type: generic?1:c, inside })
  }
  const phases = boxes.filter((t) => t.type === 1)
  if (phases.length < 2 || phases.length > 350) return null
  const startY = Math.min(...phases.map((t) => t.y)),
    endY = Math.max(...boxes.filter((t) => t.type !== 7).map((t) => t.y + t.h))
  for (let i = boxes.length - 1; i >= 0; i--)
    if (boxes[i].type === 7 && (boxes[i].y < startY - 5 || boxes[i].y > endY)) boxes.splice(i, 1)
  const used = new Set(boxes.flatMap((b) => b.inside))
  const unit = phases.map((t) => t.h).sort((a, b) => a - b)[Math.floor(phases.length / 2)]
  // Merge neighbouring blue dashes without crossing a topic box.
  const seen = new Set(),
    radius = unit * 0.235
  const grid = new Map()
  for (const d of dots) {
    for (const idx of d.points) {
      const col = Math.floor((idx % W) / radius),
        row = Math.floor(idx / W / radius),
        key = row * 10000 + col
      if (!grid.has(key)) grid.set(key, new Set())
      grid.get(key).add(d)
    }
  }
  for (const d of dots) {
    if (seen.has(d)) continue
    const batch = [d],
      wire = [],
      visited = new Set()
    seen.add(d)
    for (const part of batch)
      for (const idx of part.points) {
        wire.push(idx)
        const key = Math.floor(idx / W / radius) * 10000 + Math.floor((idx % W) / radius)
        if (visited.has(key)) continue
        visited.add(key)
        for (const delta of [-10001, -10000, -9999, -1, 0, 1, 9999, 10000, 10001]) {
          for (const other of grid.get(key + delta) || []) {
            if (!seen.has(other)) {
              batch.push(other)
              seen.add(other)
            }
          }
        }
      }
    if (wire.length > 20 && wires.length < 1000) wires.push(wire)
  }
  if(generic&&!wires.length)return null
  // Small nested labels in a white or grey frame, e.g. a group of pointer types.
  const insideFrame = (f, t) =>
    t.x + t.w / 2 > f.x && t.x + t.w / 2 < f.x + f.w && t.y + t.h / 2 > f.y && t.y + t.h / 2 < f.y + f.h
  const nests = frames.filter(
    (f) =>
      f.h > unit * 1.65 &&
      boxes.some((t) => t.type !== 1 && insideFrame(f, t)) &&
      !phases.some((t) => insideFrame(f, t)),
  )
  // Keep navigation beyond the roadmap as review text.
  const trailingFrames = nests.filter(
    (f) =>
      f.y > Math.max(...phases.map((t) => t.y + t.h)) &&
      boxes.filter((t) => insideFrame(f, t)).every((t) => t.type === 7),
  )
  for (let i = boxes.length - 1; i >= 0; i--)
    if (trailingFrames.some((f) => insideFrame(f, boxes[i]))) {
      for (const t of boxes[i].inside) used.delete(t)
      boxes.splice(i, 1)
    }
  const first = Math.min(...phases.map((t) => t.y)),
    last = Math.max(...boxes.map((t) => t.y + t.h))
  for (const t of lines) {
    if (
      trailingFrames.some((f) => insideFrame(f, t)) ||
      used.has(t) ||
      t.y < first ||
      t.y > last + unit ||
      t.text.length > 75
    )
      continue
    const cx = t.x + t.w / 2,
      cy = t.y + t.h / 2
    const aligned = boxes.find(
      (b) => Math.abs(b.x + b.w / 2 - cx) < unit * 0.35 && Math.abs(b.y + b.h / 2 - cy) < unit * 2.1,
    )
    const idx = Math.floor(cy) * W + Math.floor(t.x - 3)
    const gray = pix[4 * idx] === pix[4 * idx + 1] && pix[4 * idx] > 200 && pix[4 * idx] < 255
    if (!nests.some((f) => insideFrame(f, t)) && !gray) continue
    if (!nests.some((f) => insideFrame(f, t)) && t.text.length > 30) continue

    if (!gray && /^(?:visit |continue |have a look|keep learning|start .* development)/i.test(t.text))
      continue
    const w = aligned?.w || t.w
    boxes.push({ ...t, x: cx - w / 2, y: cy - unit * 0.39, w, h: unit * 0.78, type: 5, inside: [t] })
    used.add(t)
  }
  // Keep a wrapped paragraph together inside a callout.
  for (const f of nests) {
    const items = boxes.filter((b) => b.type === 5 && insideFrame(f, b)).sort(rowOrder)
    if (items.length < 3 || !items.slice(1).every((b, i) => b.y - items[i].y < unit * 0.72)) continue
    const head = items[0]
    head.inside = items.flatMap((b) => b.inside)
    head.text = items.map((b) => b.text).join(' ')
    head.url = items.find((b) => b.url)?.url
    head.x = f.x
    head.w = f.w
    head.h = items.at(-1).y + items.at(-1).h - head.y
    for (const b of items.slice(1)) boxes.splice(boxes.indexOf(b), 1)
  }
  const pairs = [],
    spokes = new Map()
  for (const wire of wires) {
    const hits = []
    const minx = wire[0] % W,
      miny = Math.floor(wire[0] / W)
    for (const p of boxes) {
      if (
        Math.abs(p.y - miny) > wire.length + p.h + unit ||
        Math.abs(p.x - minx) > wire.length + p.w + unit
      )
        continue
      const pad = Math.max(5, unit * 0.37)
      for (let j = 0; j < wire.length; j += 2) {
        let x = wire[j] % W,
          y = wire[j] / W
        if (x > p.x - pad && x < p.x + p.w + pad && y > p.y - pad && y < p.y + p.h + pad) {
          hits.push(p)
          break
        }
      }
    }
    const heads = hits.filter((t) => t.type === 1)
    if (heads.length >= 2) {
      // A continuous fork can touch several boxes. Resolve a common stem by
      // reading order and flag its direction, without linking sibling branches.
      // A filled arrowhead leaves more ink next to its target than a plain stem.
      const weight=new Map(heads.map(box=>[box,0]))
      const radius=Math.min(25,unit*.38)
      for(const idx of wire){
        const x=idx%W,y=idx/W
        for(const box of heads){
          const dx=Math.max(box.x-x,x-box.x-box.w,0),dy=Math.max(box.y-y,y-box.y-box.h,0)
          if(dx*dx+dy*dy<radius*radius)weight.set(box,weight.get(box)+1)
        }
      }
      const sortedHeads=ordered(heads)
      const lightest=sortedHeads.reduce((a,b)=>weight.get(a)<=weight.get(b)?a:b)
      const stem=sortedHeads.every(h=>h===lightest||weight.get(h)>weight.get(lightest)*1.55+10)
        ?lightest:sortedHeads[0]
      for(const end of heads) if(end!==stem)pairs.push([stem,end,stem===lightest&&weight.get(end)>weight.get(stem)*1.55+10])
      stem.review ||= heads.length>2?'Check branch direction':'Check connector direction'
    }
    if (heads.length === 1 && wire.length < unit * unit * 1.25)
      for (const item of hits) if (item.type !== 1) spokes.set(item, heads[0])
  }
  // Begin with the topmost row, and follow paths across alternating rows.
  const sorted = [],
    remaining = new Set(ordered(phases))
  const connected = (a, b) => pairs.some((pair) => pair.includes(a) && pair.includes(b))
  while (remaining.size) {
    const last = sorted.at(-1),
      rest = [...remaining],
      top = rest[0].y
    const row = rest.filter((t) => t.y < top + unit * 0.7)
    const dist = (t) => (last ? Math.hypot(t.x + t.w / 2 - last.x - last.w / 2, t.y - last.y) : t.x)
    const adjacent = last ? rest.filter((t) => connected(t, last) && t.y <= top + unit * 2) : []
    const next = (adjacent.length ? adjacent : row).sort((a, b) =>
      Math.abs(dist(a)-dist(b))<unit*.12 && Math.abs(a.y-b.y)<unit*.5 ? a.x-b.x : dist(a)-dist(b))[0]
    sorted.push(next)
    remaining.delete(next)
  }
  const links = []
  for (const [a,b,directed] of pairs) {
    const i=sorted.indexOf(a), j=sorted.indexOf(b)
    const from=directed?i:Math.min(i,j),to=directed?j:Math.max(i,j)
    if(!links.some(([a,b])=>a===from&&b===to))links.push([from,to])
  }
  for (let i=1;i<sorted.length;i++)
    if(!links.some(([a,b])=>a===i||b===i)) sorted[i].review='No connector detected. Check this topic.'
  if(generic&&!links.length)return null
  const others = ordered(boxes.filter((b) => b.type !== 1))
  for (const p of sorted) {
    p.children = []
    p.cost = 0
    p.parent = p
  }
  // Multi-source shortest paths favour stacks of aligned subtopics, then side branches.
  const todo = new Set(others),
    front = [...sorted]
  for (const b of others) b.cost = Infinity
  while (front.length && todo.size) {
    const a = front.pop()
    for (const b of todo) {
      const dx = Math.abs(a.x + a.w / 2 - b.x - b.w / 2),
        dy = Math.abs(a.y + a.h / 2 - b.y - b.h / 2)
      const gx = Math.max(0, dx - (a.w + b.w) / 2),
        gy = Math.max(0, dy - (a.h + b.h) / 2)
      const column =
        dx < unit * 0.48 ||
        Math.abs(a.x - b.x) < unit * 0.27 ||
        Math.abs(a.x + a.w - b.x - b.w) < unit * 0.27
      const stack = a.type !== 1 && column && gy < unit * 0.58
      const cost =
        spokes.get(b) === a
          ? unit * 0.06
          : a.cost +
            (stack
              ? 0.065 * unit
              : Math.hypot(gx, gy) + 0.34 * unit + Math.min(dx, dy) * 0.38 + (column ? 0 : 0.33 * unit))
      if (cost < b.cost) {
        b.cost = cost
        b.parent = a.parent
      }
    }
    if (!front.length) {
      let best
      for (const b of todo) if (!best || b.cost < best.cost) best = b
      todo.delete(best)
      front.push(best)
    }
  }
  for (const f of nests) {
    const members = others.filter((b) => insideFrame(f, b))
    if (!members.length) continue
    const closest = sorted
      .map((p) => ({
        p,
        d: Math.hypot(
          p.x + p.w / 2 - f.x - f.w / 2,
          Math.max(0, Math.abs(p.y + p.h / 2 - f.y - f.h / 2) - (p.h + f.h) / 2),
        ),
      }))
      .sort((a, b) => a.d - b.d)[0]
    const above = others
      .filter(
        (t) =>
          t.y + t.h <= f.y + 5 &&
          f.y - t.y - t.h < unit * 0.95 &&
          Math.abs(t.x + t.w / 2 - f.x - f.w / 2) < unit * 0.48,
      )
      .sort((a, b) => b.y - a.y)[0]
    const owner = above?.parent || members.find((t) => spokes.has(t))?.parent || members[0].parent
    for (const b of members)
      b.parent = above || spokes.has(members[0]) ? owner : closest.d < unit * 1.8 ? closest.p : owner
  }
  // One phase within a frame is stronger evidence than distance across its border.
  for (const f of frames.filter((f) => f.h > unit * 1.65).sort((a, b) => b.w * b.h - a.w * a.h)) {
    const contained = sorted.filter((t) => insideFrame(f, t))
    if (contained.length === 1) for (const b of others) if (insideFrame(f, b)) b.parent = contained[0]
  }
  const legend =
    lines.some((l) => /beginner topics/i.test(l.text)) &&
    lines.some((l) => /optional.*learn/i.test(l.text))
  if (legend)
    for (const b of boxes) {
      const colors = { Beginner: 0, Intermediate: 0, Optional: 0, Advanced: 0 }
      for (const side of [b.x, b.x + b.w])
        for (let x = Math.round(side - unit * 0.17); x <= side + unit * 0.17; x++)
          for (let y = Math.round(b.y + b.h * 0.33); y < b.y + b.h * 0.67; y++) {
            const i = 4 * (y * W + x),
              r = pix[i],
              g = pix[i + 1],
              blue = pix[i + 2]
            if (r < 25 && g < 25 && blue < 25) colors.Advanced++
            if (r < 150 && g > 70 && g < 155 && blue < 55) colors.Beginner++
            if (blue > 185 && r < 110 && g > 65) colors.Intermediate++
            if (r === g && g === blue && g >= 135 && g <= 185) colors.Optional++
          }
      colors.Advanced = Math.max(0, colors.Advanced - unit * unit * 0.049)
      const best = Object.keys(colors).sort((a, c) => colors[c] - colors[a])[0]
      if (colors[best] > unit * unit * 0.031) b.level = best
    }
  for (const b of others) {
    if (b.type === 5 || b.type === 7 || (b.type === 4 && !spokes.has(b)) || b.cost > unit * 2.55)
      b.parent.review ||= 'Check grouped topics'
    b.parent.children.push(b)
  }
  const plain = ({ text, x, y, w, h, url, review, level, inside }) => ({
    text, x, y, w, h, url, review, level, urls:inside.flatMap(t=>t.urls??[])
  })
  return {
    groups: sorted.map((p) => ({ ...plain(p), children: p.children.map(plain) })),
    links,
    remaining: lines.filter((x) => !used.has(x)),
  }
}
