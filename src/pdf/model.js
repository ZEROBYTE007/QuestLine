import { createId as id } from '../lib/id.ts'
import { arrowDiagram, outline, designated, safeUrl, attach } from './structure.js'
export { safeUrl }
const src = (p, t) => ({
  page: p.page,
  x: t.x / p.W,
  y: t.y / p.H,
  w: t.w / p.W,
  h: t.h / p.H,
  text: t.text,
  url: safeUrl(t.url),
  urls: t.urls,
})
export const task = (title, source, url, level) => ({
  id: id(),
  title,
  source,
  level,
  challenge: designated.test(title),
  optional: level === 'Optional' || /^\s*(?:\[optional\]|optional[:\s])/i.test(title),
  resource: safeUrl(url || source?.url || title.match(/https?:\/\/[^\s]+/i)?.[0]),
  steps: [],
  prompt: '',
  xp: 40,
})
export const phase = (title, source) => ({ ...task(title, source), quests: [] })
export const chain = (phases) => phases.slice(1).map((p, i) => [phases[i].id, p.id])
export const count = (d) => d.phases.reduce((n, p) => n + 1 + Math.max(1, p.quests.length), 0)
function category(title) {
  if (
    /running|walk|fitness|workout|sport|marathon|strength|dance|exercise|training plan|swim|yoga|cycling|nutrition|wellness/i.test(
      title,
    )
  )
    return 'Fitness'
  if (
    /music|violin|piano|guitar|paint|photo|writing|drawing|illustration|design|pottery|\bart\b|sewing|film|creative/i.test(
      title,
    )
  )
    return 'Creative'
  if (
    /backend|front.?end|full.?stack|developer|programming|software|comput|^C\+\+|python|javascript|devops|data science|cloud|database|engineer|tech\b/i.test(
      title,
    )
  )
    return 'Tech'
  return 'Academics'
}
function readableName(s) {
  return (
    s
      .replace(/\.pdf$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Imported roadmap'
  )
}

// Only use columns when a real header establishes both the group and task fields.
function timetable(p, d) {
  const rows = []
  for (const t of p.lines) {
    let row = rows.at(-1)
    if (!row || Math.abs(t.y - row[0].y) > t.h * 0.44) rows.push((row = []))
    row.push(t)
  }
  const key = (t) => {
    const k = t.text.trim().replace(/:$/, '').toLowerCase()
    if (/^(phase|section|module|unit|week|day|lesson|chapter|month|stage|category)$/.test(k))
      return 'phase'
    if (/^(topic|assignment|task|quest|activity|exercise|project|session|objective|workout)s?$/.test(k))
      return 'task'
    if (/^(subtopic|checklist|step)s?$/.test(k)) return 'step'
    if (/^(due|deadline|due date|date)$/.test(k)) return 'date'
    if (/^(url|link|resource|reading)s?$/.test(k)) return 'resource'
    return 'note'
  }
  const i = rows.findIndex((r) => r.some((t) => key(t) === 'phase') && r.some((t) => key(t) === 'task'))
  if (i < 0 || rows.length === i + 1) return
  const header = rows[i]
  const groups = [],
    notes = rows
      .slice(0, i + 1)
      .flat()
      .map((t) => src(p, t))
  let cur
  for (const cells of rows.slice(i + 1)) {
    const fields = {}
    for (const c of cells) {
      const col = header.reduce((a, b) => (Math.abs(a.x - c.x) <= Math.abs(b.x - c.x) ? a : b))
      const name = key(col)
      ;(fields[name] ??= []).push(c)
    }
    const text = (k) => fields[k]?.map((t) => t.text).join(' ') || ''
    if (
      !fields.task ||
      (!cur && !fields.phase) ||
      text('task') === header.find((t) => key(t) === 'task').text
    ) {
      notes.push(...cells.map((t) => src(p, t)))
      continue
    }
    if (fields.phase && cur?.title !== text('phase')) {
      cur = phase(text('phase'), src(p, fields.phase[0]))
      cur.table=true
      cur.review = 'Check table columns'
      groups.push(cur)
    }
    const q = task(
      text('task'),
      src(p, fields.task[0]),
      fields.resource?.[0]?.url || fields.task[0].url || text('resource'),
    )
    q.prompt = cells
      .filter((t) => !fields.task.includes(t) && !fields.phase?.includes(t))
      .map((t) => t.text)
      .join('\n')
    if (/^(project|assignment)s?$/i.test(header.find(t=>key(t)==='task').text)) q.challenge=true
    if (fields.step) q.steps=text('step').split(/\s*[;•]\s*/).filter(Boolean)
    for(const t of cells){
      if(fields.phase?.includes(t))continue
      attach(q,{...t,source:fields.task[0]===t?q.source:src(p,t)},cur,!!fields.date?.includes(t))
    }
    cur.quests.push(q)
  }
  if (!groups.length) return
  if (i === 1 && !d.phases.length) d.title = rows[0].map((t) => t.text).join(' ')
  d.notes.push(...notes)
  return groups
}
export function draftFrom(pages, filename, meta = '', mode = 'auto') {
  const d = {
    title:
      meta?.trim() && !/^(untitled|about:blank|https?:|microsoft word)/i.test(meta)
        ? meta
        : readableName(filename),
    filename,
    phases: [],
    links: [],
    notes: [],
    empty: [],
    mode,
  }
  const plain = []
  function flush() {
    if (!plain.length) return
    const sub = { title: d.title, notes: d.notes, phases: [] }
    outline(plain, sub, mode, {src, task, phase})
    if (!d.phases.length) d.title = sub.title
    append(sub.phases, chain(sub.phases))
    plain.length = 0
  }
  function append(group, links) {
    if (!group.length) return
    if (d.phases.length) {
      group[0].review ||= 'Check the connection between pages'
      d.links.push([d.phases.at(-1).id, group[0].id])
    }
    d.phases.push(...group)
    d.links.push(...links)
  }
  for (const p of pages) {
    d.notes.push(...(p.unlinked??[]).map(t=>src(p,t)))
    if (!p.lines.length) {
      d.empty.push(p.page)
      continue
    }
    const diagram=mode==='auto' && (p.diagram || arrowDiagram(p))
    if (mode === 'auto' && !diagram) {
      const table = timetable(p, d)
      if (table) {
        flush()
        // Adjacent pages often repeat the column header and the final row group.
        const prior=d.phases.at(-1)
        if(prior?.table && prior.title===table[0].title)prior.quests.push(...table.shift().quests)
        if(table.length)append(table,chain(table))
        continue
      }
    }
    if (!diagram) {
      plain.push(p)
      continue
    }
    flush()
    const title=diagram.remaining.find(t=>t.y<Math.min(...diagram.groups.map(g=>g.y))&&t.text.length<160)
    if(title&&!d.phases.length&&(!meta||title.h>diagram.groups[0].h*.35))d.title=title.text
    const group = diagram.groups.map((t) => {
      const a = phase(t.text, src(p, t))
      a.review = t.review
      attach(a,t,a)
      a.level = t.level
      a.quests = t.children.map(v=>{
        const q=task(v.text,src(p,v),v.url,v.level)
        attach(q,v,a)
        return q
      })
      return a
    })
    d.notes.push(...diagram.remaining.map((t) => src(p, t)))
    append(
      group,
      diagram.links.map(([a, b]) => [group[a].id, group[b].id]),
    )
  }
  flush()
  if (!d.phases.length && d.notes.length) {
    const t = d.notes.shift()
    const single = phase(t.text, t)
    single.review = 'No section heading found. Check the grouping.'
    d.phases.push(single)
  }
  d.category = category(d.title)
  return d
}
export function roadmap(d) {
  if (!d.title.trim() || !d.phases.length)
    throw Error('Give the roadmap a title and at least one phase.')
  // A saved PDF map must also fit a restorable JSON blueprint.
  if(d.title.length>2000 || d.phases.some(p=>[p,...p.quests].some(v=>
    v.title.length>2000 || v.prompt?.length>8000 || v.notes?.length>8000 ||
    v.steps.length>5500 || v.steps.some(t=>t.length>2000))))
    throw Error('Shorten the long title, description, notes or checklist in preview before importing.')
  if (d.links.length + count(d) - d.phases.length > 900)
    throw Error('Use up to 900 connections. Remove some links first.')
  if (count(d) > 300) throw Error('Use up to 300 nodes at a time. Select fewer pages or remove phases.')
  const nodes = [],
    edges = [],
    connect = (source, target) => edges.push({ id: id(), source, target })
  const today = new Date(),
    utc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  function add(v, kind, x, y) {
    const title = v.title.trim()
    if (!title) throw Error('Each phase and task needs a title.')
    const date = Date.parse(v.deadline)
    const due = Number.isFinite(date) ? Math.round((date - utc) / 86400000) : 0
    const { id, steps, prompt, level, source, optional } = v
    nodes.push({
      id,
      kind,
      title,
      level,
      optional,
      challenge: kind === 'Quest' && !!v.challenge,
      source,
      position: { x, y },
      mobile: { x: kind === 'Phase' ? 150 : 186, y: 164 + nodes.length * 148 },
      due,
      unscheduled: !Number.isFinite(date),
      xp: kind === 'Phase' ? 0 : v.xp,
      steps,
      checked: steps.map(() => false),
      done: false,
      prompt,
      notes:v.notes||'',
      resource: safeUrl(v.resource),
      resources:(v.resources||[]).map(safeUrl).filter(Boolean),
    })
  }
  d.phases.forEach((p, i) => {
    const x = 150 + i * 260
    add(p, 'Phase', x, 160)
    const children = p.quests.length ? p.quests : [{ ...p, id: id() }]
    children.forEach((q, j) => {
      add(q, 'Quest', x+36, 308 + j * 136)
      connect(p.id, q.id)
    })
  })
  const ids = new Set(d.phases.map(p=>p.id))
  if(d.links.some(([a,b])=>!ids.has(a)||!ids.has(b)||a===b))throw Error('Check phase connections before importing.')
  for (const [a, b] of d.links) connect(a, b)
  return {
    id: id(),
    title: d.title.trim(),
    category: d.category,
    level: 'Beginner',
    hours: 5,
    days: 90,
    current: d.phases[0].id,
    nodes,
    edges,
    imported: true,
    pdfName: d.filename,
  }
}
