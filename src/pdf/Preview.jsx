import {Choice} from '../productivity/Choice'
import { useState, useLayoutEffect, useRef, useEffect } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Undo2,
  Redo2,
  Layers,
  FileText,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minus,
  Plus,
  TriangleAlert,
  Pencil,
  BookOpen,
  Monitor,
  CodeXml,
  Settings,
  Check,
  X,
  Trash2,
  GripVertical,
  Link2,
  Upload,
  FileUp,
  Info,
} from 'lucide-react'
import { useGame } from '../store/useGameStore'
import { categories } from '../data/mockData'
import { team } from '../world'
import { draftFrom, roadmap, phase, task, count, chain, safeUrl } from './model'
import { samplePdf } from './sample'

function Tool({ label, icon: Icon, onClick, ...props }) {
  return (
    <button
      type="button"
      className="pdf-tool"
      title={label}
      aria-label={label}
      onClick={onClick}
      {...props}
    >
      <Icon />
    </button>
  )
}
function Sheet({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog ref={ref} className="pdf-sheet" onCancel={close} aria-label={title}>
      <article>
        <div className="pdf-bar">
          <h2>{title}</h2>
          <Tool label="Close" icon={X} onClick={close} />
        </div>
        {children}
      </article>
    </dialog>
  )
}
function Editor({ draft, group, item, commit, close, creating }) {
  const isPhase = group === item
  const [v, set] = useState({ ...item }),
    [parent, move] = useState(group.id),
    [links, L] = useState(draft.links.filter((e) => e[0] === group.id).map((e) => e[1]))
  const [pos, P] = useState(isPhase ? draft.phases.indexOf(group) : group.quests.indexOf(item))
  const urls=[v.resource??'',...v.resources??[]]
  const edit = (patch) => set({ ...v, ...patch })
  const dest = draft.phases.find((p) => p.id === parent)
  const list = isPhase ? draft.phases : dest.quests
  function finish(remove = false) {
    const d = structuredClone(draft)
    if (isPhase) {
      d.phases = d.phases.filter((p) => p.id !== v.id)
      if (!remove) d.phases.splice(pos, 0, { ...v })
      if (
        pos !== draft.phases.indexOf(group) &&
        !remove &&
        d.links.length === draft.phases.length - 1 &&
        chain(draft.phases).every(([a, b]) => d.links.some((e) => e[0] === a && e[1] === b)) &&
        JSON.stringify(links) ===
          JSON.stringify(d.links.filter((e) => e[0] === group.id).map((e) => e[1]))
      )
        d.links = chain(d.phases)
      else {
        d.links = d.links.filter(([a, b]) => a !== group.id && (!remove || b !== group.id))
        if (!remove) for (const to of links) d.links.push([group.id, to])
        if (remove) {
          const incoming = draft.links.filter((e) => e[1] === group.id),
            out = draft.links.filter((e) => e[0] === group.id)
          if (
            incoming.length === 1 &&
            out.length === 1 &&
            incoming[0][0] !== out[0][1] &&
            !d.links.some((e) => e[0] === incoming[0][0] && e[1] === out[0][1])
          )
            d.links.push([incoming[0][0], out[0][1]])
        }
      }
    } else {
      const source = d.phases.find((p) => p.id === group.id)
      source.quests = source.quests.filter((q) => q.id !== v.id)
      if (!remove)
        d.phases
          .find((p) => p.id === parent)
          .quests.splice(pos, 0, { ...v, steps: v.steps.map((t) => t.trim()).filter(Boolean) })
    }
    commit(d, remove && isPhase ? d.phases[0].id : parent, remove ? undefined : v.source)
    close()
  }
  return (
    <Sheet title={isPhase ? 'Edit phase' : 'Edit quest'} close={close}>
      <label>
        Title
        <input autoFocus value={v.title} onChange={(e) => edit({ title: e.target.value })} />
      </label>
      {!isPhase && (
        <label>
          Phase
          <Choice
            value={parent}
            onChange={(e) => {
              move(e.target.value)
              P(
                e.target.value === group.id
                  ? group.quests.indexOf(item)
                  : draft.phases.find((p) => p.id === e.target.value).quests.length,
              )
            }}
          >
            {draft.phases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Choice>
        </label>
      )}
      <label>
        Position
        <Choice value={pos} onChange={(e) => P(+e.target.value)}>
          {Array.from({ length: list.length + Number(parent !== group.id) }, (_, i) => (
            <option key={i} value={i}>
              {i + 1}
            </option>
          ))}
        </Choice>
      </label>
      {isPhase ? (
        <details>
          <summary>
            <Link2 size={15} /> Connect to phases ({links.length})
          </summary>
          <div className="pdf-choices">
            {draft.phases
              .filter((p) => p !== group)
              .map((p) => (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    checked={links.includes(p.id)}
                    onChange={(e) =>
                      L(e.target.checked ? [...links, p.id] : links.filter((x) => x !== p.id))
                    }
                  />
                  {p.title}
                </label>
              ))}
          </div>
        </details>
      ) : (
        <>
          <div className="pdf-fields">
            <label>
              Base XP
              <input
                type="number"
                min={0}
                max={500}
                value={v.xp}
                onChange={(e) => edit({ xp: Math.max(0, Math.min(500, Math.round(+e.target.value))) })}
              />
            </label>
            <label>
              Deadline
              <input
                type="date"
                value={v.deadline || ''}
                onChange={(e) => edit({ deadline: e.target.value })}
              />
            </label>
          </div>
          <label className="pdf-option">
            <input
              type="checkbox"
              checked={v.optional}
              onChange={(e) => edit({ optional: e.target.checked })}
            />
            Optional quest
          </label>
          <label className="pdf-option">
            <input
              type="checkbox"
              checked={!!v.challenge}
              onChange={(e) => edit({ challenge: e.target.checked })}
            />
            Boss challenge · require proof
          </label>
          <label>
            Checklist · one item per line
            <textarea
              rows={3}
              value={v.steps.join('\n')}
              onChange={(e) => edit({ steps: e.target.value.split('\n') })}
            />
          </label>
        </>
      )}
      <label>
        Description
        <textarea rows={2} value={v.prompt} onChange={(e) => edit({ prompt: e.target.value })} />
      </label>
      <label>
        Notes
        <textarea rows={2} value={v.notes||''} onChange={e=>edit({notes:e.target.value})}/>
      </label>
      <label>
        Learning resources · one URL per line
        <textarea rows={2} value={urls.join('\n')} placeholder="https://" onChange={e=>{
          const [resource,...resources]=e.target.value.split('\n')
          edit({resource,resources})
        }}/>
      </label>
      {urls.some(url=>url&&!safeUrl(url))&&<p role="alert">Use an HTTP or HTTPS link on each line.</p>}
      {v.source && (
        <p>
          Page {v.source.page} · {v.source.text}
        </p>
      )}
      <div className="pdf-bar">
        <button
          disabled={creating || (isPhase && draft.phases.length === 1)}
          onClick={() => finish(true)}
        >
          <Trash2 /> {isPhase ? 'Remove phase and tasks' : 'Remove quest'}
        </button>
        <button
          disabled={!v.title.trim() || (urls.some(url=>url&&!safeUrl(url)))}
          className="black"
          onClick={() => finish()}
        >
          Save
        </button>
      </div>
    </Sheet>
  )
}
function Source({ doc, source, related, locate, visible }) {
  const [num, N] = useState(1),
    [zoom, Z] = useState(1),
    viewport = useRef(),
    marker = useRef()
  const page = doc.pages[num - 1]
  useLayoutEffect(() => {
    if (source) N(source.page)
  }, [source])
  useLayoutEffect(() => {
    if (source && source.page === num && marker.current) {
      const el = viewport.current,
        m = marker.current
      el.scrollTo({
        left: m.offsetLeft + (m.offsetWidth - el.clientWidth) / 2,
        top: m.offsetTop + (m.offsetHeight - el.clientHeight) / 2,
      })
    } else viewport.current.scrollTo(0, 0)
  }, [num, zoom, source, visible])
  const box = (t) => ({
    top: t.y * 100 + '%',
    left: t.x * 100 + '%',
    width: t.w * 100 + '%',
    height: t.h * 100 + '%',
  })
  return (
    <section className="pdf-pane pdf-original">
      <div className="pdf-bar">
        <b>
          <FileText />
          Original PDF
        </b>
        <div className="pdf-buttons">
          {doc.pages.length > 1 && (
            <Tool
              label="Previous page"
              icon={ChevronLeft}
              disabled={num === 1}
              onClick={() => N(num - 1)}
            />
          )}
          <code>
            {num} / {doc.pages.length}
          </code>
          {doc.pages.length > 1 && (
            <Tool
              label="Next page"
              icon={ChevronRight}
              disabled={num === doc.pages.length}
              onClick={() => N(num + 1)}
            />
          )}
          <i />
          <Tool
            label="Zoom out PDF"
            icon={Minus}
            disabled={zoom <= 0.5}
            onClick={() => Z(zoom - 0.25)}
          />
          <code>{Math.round(zoom * 100)}%</code>
          <Tool label="Zoom in PDF" icon={Plus} disabled={zoom >= 3} onClick={() => Z(zoom + 0.25)} />
          <Tool label="Fit page width" icon={Maximize} onClick={() => Z(1)} />
        </div>
      </div>
      <div className="pdf-paper" ref={viewport}>
        <div
          style={{ width: zoom * 100 + '%', position: 'relative', aspectRatio: page.W + '/' + page.H }}
        >
          <img
            draggable="false"
            src={page.url}
            alt={'Page ' + num + ' of ' + doc.filename}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              locate(num, (e.clientX - rect.x) / rect.width, (e.clientY - rect.y) / rect.height)
            }}
          />
          {related.filter(t=>t!==source&&t.page===num).map((t,i)=><span key={i} className="pdf-related" style={box(t)}/>)}
          {num === source?.page && <span ref={marker} className="pdf-marker" style={box(source)} />}
        </div>
      </div>
    </section>
  )
}
const icons = [BookOpen, Monitor, Settings, CodeXml]
function Graph({ draft, group, select, edit, commit, source, jump, add, layout, setLayout }) {
  const [scale, Z] = useState(1),
    screen = useRef(),
    drag = useRef(),
    [moving, M] = useState(null),
    [width, W] = useState(740)
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => W(e.contentRect.width))
    o.observe(screen.current)
    return () => o.disconnect()
  }, [])
  const cols = width < 560 ? 1 : 2,
    step = Math.min(390, Math.max(245, width / cols)),
    card = Math.min(314, step - 36)
  const starts = [],
    points = {},
    phases = draft.phases
  let y = 93
  for (let i = 0; i < phases.length; i += cols) {
    starts.push(y)
    y += phases.slice(i, i + cols).includes(group)
      ? 205 + Math.min(212, 44 * (1 + group.quests.length))
      : 198
  }
  const pageBase = new Map()
  let bottom = 88
  if (layout === 'spatial')
    for (const p of phases
      .filter((p) => p.source)
      .sort((a, b) => a.source.page - b.source.page || a.source.y - b.source.y)) {
      const s = p.source
      if (!pageBase.has(s.page)) pageBase.set(s.page, bottom)
      const x = Math.max(18, Math.min(1020, (s.x + s.w / 2) * 1340 - card / 2))
      let top = pageBase.get(s.page) + s.y * 3200
      for (const other of Object.values(points))
        if (Math.abs(other.x - x) < card + 12 && Math.abs(top - other.y) < other.h + 15)
          top = other.y + other.h + 16
      const h = p === group ? 360 : 135
      points[p.id] = { x, y: top, h }
      bottom = Math.max(bottom, top + h + 24)
    }
  for (const [i, p] of phases.entries()) {
    const pos =
      layout === 'spatial'
        ? points[p.id] || { x: 15, y: bottom + i * 155 }
        : {
            x:
              (width - step * cols) / 2 +
              (Math.floor(i / cols) % 2 ? cols - 1 - (i % cols) : i % cols) * step +
              (step - card) / 2,
            y: starts[Math.floor(i / cols)],
          }
    const manual = p[layout]
    points[p.id] = moving?.id === p.id ? moving : manual || pos
  }
  const w = Math.max(width, ...Object.values(points).map((p) => p.x + card + 12)),
    h = Math.max(
      ...Object.values(points).map((p) => p.y + 190),
      group ? points[group.id].y + 420 : 0,
      330,
    )
  const center = (p, z = scale) => {
    const el = screen.current
    if (!el || !p) return
    el.scrollTo({ left: (p.x + card / 2) * z - el.clientWidth / 2, top: p.y * z - 95 })
  }
  useLayoutEffect(() => {
    if ((jump || layout === 'spatial') && group && width > 0) center(points[group.id])
  }, [jump, layout, width])
  useLayoutEffect(()=>{
    const active=screen.current?.querySelector('.pdf-tasks .focused')
    if(active)active.scrollIntoView?.({block:'nearest',inline:'nearest'})
  },[jump,source])
  function zoom(z) {
    const el = screen.current
    const x = (el.scrollLeft + el.clientWidth / 2) / scale,
      y = (el.scrollTop + el.clientHeight / 2) / scale
    Z(z)
    requestAnimationFrame(() => el.scrollTo(x * z - el.clientWidth / 2, y * z - el.clientHeight / 2))
  }
  return (
    <section className="pdf-pane pdf-graph">
      <div className="pdf-bar">
        <b>
          <Layers />
          Roadmap preview
        </b>
        <div className="pdf-buttons">
          <Choice
            title="Preview only. Studio arranges editable quests below each phase."
            aria-label="Preview layout"
            value={layout}
            onChange={(e) => {
              setLayout(e.target.value)
              Z(1)
            }}
          >
            <option value="auto">Questline layout</option>
            <option value="spatial">Source layout</option>
          </Choice>
          <Tool label="Add phase" icon={Plus} onClick={() => add()} />
        </div>
      </div>
      <div className="pdf-surface" ref={screen}>
        <div style={{ width: w * scale, height: h * scale, position: 'relative', overflow: 'hidden' }}>
          <div className="pdf-world" style={{ width: w, height: h, transform: 'scale(' + scale + ')' }}>
            <button className="pdf-name" onClick={() => edit(null)} title="Edit roadmap settings">
              {draft.title} <Pencil />
            </button>
            <svg className="pdf-paths" width={w} height={h}>
              <defs><marker id="pdf-arrow" orient="auto" markerWidth="8" markerHeight="8" refX="7" refY="4"><polygon points="0 0,8 4,0 8" fill="var(--ink)"/></marker></defs>
              {draft.links.map(([i, j]) => {
                const a = points[i],
                  b = points[j]
                if (!a || !b) return null
                const same = Math.abs(a.y - b.y) < 65
                const x = a.x + (same ? (a.x < b.x ? card : 0) : card / 2),
                  u = b.x + (same ? (a.x < b.x ? 0 : card) : card / 2)
                const y = a.y + (same ? 62 : a.y < b.y ? 126 : 0),
                  v = b.y + (same ? 62 : a.y < b.y ? 0 : 126)
                const path =
                  'M' +
                  x +
                  ',' +
                  y +
                  ' C' +
                  (same ? (x + u) / 2 : x) +
                  ',' +
                  (same ? y : (y + v) / 2) +
                  ' ' +
                  (same ? (x + u) / 2 : u) +
                  ',' +
                  (same ? v : (y + v) / 2) +
                  ' ' +
                  u +
                  ',' +
                  v
                return (
                  <g key={i + j}>
                    <path d={path} markerEnd="url(#pdf-arrow)" />
                    <path
                      className="pdf-wire"
                      d={path}
                      onClick={() =>
                        commit({ ...draft, links: draft.links.filter((e) => e[0] !== i || e[1] !== j) })
                      }
                    >
                      <title>Disconnect phases</title>
                    </path>
                  </g>
                )
              })}
            </svg>
            {phases.map((p, i) => {
              const a = points[p.id],
                expanded = p === group,
                Icon = icons[i % 4]
              return (
                <div
                  className={'pdf-phase' + (expanded ? ' open' : '')}
                  key={p.id}
                  style={{ width: card, top: a.y, left: a.x }}
                >
                  <div className="pdf-face">
                    <div className="pdf-bar">
                      <span
                        className="pdf-grip"
                        title="Move this preview card. Change Position in Edit phase to reorder the roadmap."
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId)
                          drag.current = { x: e.clientX, y: e.clientY, a }
                        }}
                        onPointerMove={(e) => {
                          const d = drag.current
                          if (d && e.currentTarget.hasPointerCapture(e.pointerId))
                            M({
                              id: p.id,
                              x: Math.max(6, d.a.x + (e.clientX - d.x) / scale),
                              y: Math.max(64, d.a.y + (e.clientY - d.y) / scale),
                            })
                        }}
                        onPointerUp={() => {
                          if (moving)
                            commit({
                              ...draft,
                              phases: phases.map((t) => (p === t ? { ...p, [layout]: moving } : t)),
                            })
                          drag.current = null
                          M(null)
                        }}
                        onPointerCancel={() => {
                          drag.current = null
                          M(null)
                        }}
                      >
                        <GripVertical />
                        <Icon /> PHASE {i + 1}
                      </span>
                      <div className="pdf-buttons">
                        {p.review && (
                          <Tool
                            icon={TriangleAlert}
                            className="pdf-flag"
                            label={p.review}
                            onClick={() => edit(p, p)}
                          />
                        )}
                        <Tool label={'Edit ' + p.title} icon={Pencil} onClick={() => edit(p, p)} />
                        <Tool
                          icon={ChevronDown}
                          label={'Toggle ' + p.title}
                          aria-expanded={expanded}
                          onClick={() => select(expanded ? null : p, null, !expanded)}
                        />
                      </div>
                    </div>
                    <button className="pdf-topic" title={p.title} onClick={() => select(p, null, true)}>
                      <strong>{p.title}</strong>
                      <code>0 / {p.quests.length || 1} tasks</code>
                      <span />
                    </button>
                  </div>
                  {expanded && (
                    <div className="pdf-tasks">
                      {p.quests.map((q) => (
                        <div key={q.id} className={source && (source === q.source || q.fragments?.includes(source)) ? 'focused' : ''}>
                          <button title={q.title} onClick={() => select(p, q)}>
                            <span />
                            {q.challenge ? 'Boss · ' : ''}
                            {q.title}
                          </button>
                          <Tool icon={Pencil} label={'Edit ' + q.title} onClick={() => edit(p, q)} />
                        </div>
                      ))}
                      {!p.quests.length && <p>Single topic · complete the phase itself</p>}
                      <button onClick={() => add(p)}>
                        <Plus /> Add quest
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="pdf-zoom">
        <Tool
          label="Zoom out roadmap"
          icon={Minus}
          disabled={scale <= 0.2}
          onClick={() => zoom(Math.max(0.2, scale - 0.15))}
        />
        <code>{Math.round(scale * 100)}%</code>
        <Tool
          label="Zoom in roadmap"
          icon={Plus}
          disabled={scale >= 2}
          onClick={() => zoom(Math.min(2, scale + 0.15))}
        />
        <Tool
          label="Reset view"
          icon={Maximize}
          onClick={() => {
            Z(1)
            screen.current.scrollTo(0, 0)
          }}
        />
      </div>
    </section>
  )
}

function SettingsPanel({ draft, doc, commit, close }) {
  const [name, N] = useState(draft.title),
    [category, C] = useState(draft.category),
    [mode, M] = useState(draft.mode)
  const [from, F] = useState(draft.from || 1),
    [to, T] = useState(draft.to || doc.pages.length)
  const refresh =
    mode !== draft.mode || from !== (draft.from || 1) || to !== (draft.to || doc.pages.length)
  const [error, E] = useState('')
  function apply() {
    let d = refresh
      ? draftFrom(
          doc.pages.filter((p) => p.page >= from && p.page <= to),
          doc.filename,
          doc.meta,
          mode,
        )
      : draft
    if (!d.phases.length) return E('Choose pages containing selectable text.')
    commit({ ...d, title: name.trim(), category, from, to }, refresh ? d.phases[0].id : undefined)
    close()
  }
  return (
    <Sheet title="Roadmap settings" close={close}>
      <label>
        Roadmap title
        <input value={name} onChange={(e) => N(e.target.value)} />
      </label>
      <label>
        Category
        <Choice value={category} onChange={(e) => C(e.target.value)}>
          {categories.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </Choice>
      </label>
      <label>
        Read pages as
        <Choice value={mode} onChange={(e) => M(e.target.value)}>
          <option value="auto">Automatic · diagram or outline</option>
          <option value="outline">Headings and lists</option>
          <option value="list">One task per line</option>
        </Choice>
      </label>
      {doc.pages.length > 1 && (
        <div className="pdf-fields">
          {[
            ['First page', from, F],
            ['Last page', to, T],
          ].map(([title, v, set]) => (
            <label key={title}>
              {title}
              <Choice value={v} onChange={(e) => set(+e.target.value)}>
                {doc.pages.map((p) => (
                  <option key={p.page}>{p.page}</option>
                ))}
              </Choice>
            </label>
          ))}
        </div>
      )}
      {refresh && (
        <p>Changing the page range or reading mode rebuilds the preview. Undo restores your edits.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="black" disabled={!name.trim() || from > to} onClick={apply}>
        {refresh ? 'Rebuild preview' : 'Save'}
      </button>
    </Sheet>
  )
}
export function Workspace({ doc, exit, replace }) {
  const initial = useRef(null)
  if (!initial.current) initial.current = draftFrom(doc.pages, doc.filename, doc.meta)
  const [draft, D] = useState(initial.current),
    [past, B] = useState([]),
    [future, F] = useState([]),
    [selected, S] = useState(draft.phases[0]?.id),
    [focus, H] = useState(null),
    [jump, J] = useState(0),
    [layout, L] = useState('auto'),
    [panel, P] = useState(''),
    [tab, T] = useState('map'),
    [error, E] = useState('')
  const { set, addJourney, notify } = useGame()
  const group = draft.phases.find((p) => p.id === selected)
  const matched=group&&[group,...group.quests].find(item=>focus&&(item.source===focus||item.fragments?.includes(focus)))
  const related=[(matched||group)?.source,...(matched||group)?.fragments??[]].filter(Boolean)
  const issue = draft.phases.filter((p) => p.review)
  const [destination, R] = useState(selected)
  const dest = draft.phases.find((p) => p.id === destination) || draft.phases[0]
  const length = count(draft)
  const [assign,assignTo]=useState('')
  const target=dest?.quests.find(q=>q.id===assign)
  const dirty = past.length > 0 || draft !== initial.current
  const cancel = () => (dirty ? P('discard') : exit())
  const close = () => P('')
  function commit(d, next, source) {
    B([...past.slice(-29), draft])
    F([])
    D(d)
    E('')
    if (next) {
      S(next)
      R(next)
      H(source??null)
      J((x) => x + 1)
    }
  }
  function restore(back) {
    const src = back ? past : future
    if (!src.length) return
    const d = src.at(-1)
    if (back) {
      F([...future, draft])
      B(past.slice(0, -1))
    } else {
      B([...past, draft])
      F(future.slice(0, -1))
    }
    D(d)
    H(null)
    E('')
    if (!d.phases.some((p) => p.id === selected)) S(d.phases[0]?.id)
    J((v) => v + 1)
  }
  useEffect(() => {
    function key(e) {
      if (panel || e.target.matches('input,textarea,select')) return
      if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        restore(!e.shiftKey && e.key.toLowerCase() === 'z')
      }
      if (e.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('questline:close-pdf', cancel)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('questline:close-pdf', cancel)
    }
  })
  function select(p, q, scroll = false) {
    S(p?.id)
    H(q?.source || null)
    if (p) R(p.id)
    if (scroll) {
      J((v) => v + 1)
      T('map')
    }
  }
  function locate(num, x, y) {
    let found,
      dist = Infinity
    for (const p of draft.phases)
      for (const q of [p, ...p.quests]) for(const a of [q.source,...q.fragments??[]]) {
        if (!a || a.page !== num) continue
        const d = Math.hypot(
          Math.max(0, Math.abs(a.x + a.w / 2 - x) - a.w / 2),
          (Math.max(0, Math.abs(a.y + a.h / 2 - y) - a.h / 2) * doc.pages[num - 1].H) /
            doc.pages[num - 1].W,
        )
        if (d < dist) {
          dist = d
          found = [p, q, a]
        }
      }
    if (found && dist < 0.035) {select(found[0],found[1],true);H(found[2])}
    else {
      const i = draft.notes.findIndex(
        (a) =>
          a.page === num &&
          x > a.x - 0.02 &&
          x < a.x + a.w + 0.02 &&
          y > a.y - 0.004 &&
          y < a.y + a.h + 0.004,
      )
      if (i >= 0) {
        H(draft.notes[i])
        P('notes')
      }
    }
  }
  function edit(p, q) {
    if (!p) return P('settings')
    select(p, q)
    P({ p, q })
  }
  function add(p) {
    if (p) {
      const q = task('New quest')
      const changed = { ...p, quests: [...p.quests, q] }
      P({
        p: changed,
        q,
        creating: { ...draft, phases: draft.phases.map((t) => (t === p ? changed : t)) },
      })
    } else {
      const fresh = phase('New phase')
      const links = draft.phases.length ? [...draft.links, [draft.phases.at(-1).id, fresh.id]] : []
      P({ p: fresh, q: fresh, creating: { ...draft, phases: [...draft.phases, fresh], links } })
    }
  }
  function launch() {
    try {
      const m = roadmap(draft)
      const squad = team()
      addJourney(m, squad)
      set({ page: 'Studio', selected: '', dialog: '', pdfFile: null, jump: undefined })
      if (!useGame.getState().toast.includes('storage'))
        notify('Imported ' + draft.phases.length + ' phases · Open Map to begin')
    } catch (e) {
      E(e.message)
    }
  }
  const review = issue.length + draft.empty.length + Number(length > 300) + Number(draft.notes.length>0)
  const totalLabel = (n,name)=>n+' '+name+(n===1?'':'s')
  const bosses = draft.phases.reduce((total,p)=>total+(p.quests.length?p.quests:[p]).filter(q=>q.challenge).length,0)
  return (
    <div className="pdf-view" data-tab={tab}>
      <div className="pdf-head">
        <Tool label="Back" icon={ArrowLeft} onClick={cancel} />
        <h1>Import preview</h1>
        <button
          className="pdf-filename"
          title="Choose another file"
          onClick={() => (dirty ? P('replace') : replace())}
        >
          <FileText />
          {doc.filename}
        </button>
        <div className="pdf-buttons">
          <Tool icon={Undo2} label="Undo" disabled={!past.length} onClick={() => restore(true)} />
          <Tool icon={Redo2} label="Redo" disabled={!future.length} onClick={() => restore(false)} />
          <Tool label="Roadmap settings" icon={Settings} onClick={() => P('settings')} />
          <button className={'pdf-review' + (review ? ' warning' : '')} onClick={() => P('review')}>
            {review ? <TriangleAlert /> : <Check />}
            {review ? review + ' to review' : 'Review'}
          </button>
        </div>
      </div>
      <div className="pdf-mobile">
        <button aria-pressed={tab === 'pdf'} onClick={() => T('pdf')}>
          Original PDF
        </button>
        <button aria-pressed={tab === 'map'} onClick={() => T('map')}>
          Roadmap
        </button>
      </div>
      <div className="pdf-panes">
        <Source related={related} visible={tab === 'pdf'} doc={doc} source={focus || group?.source} locate={locate} />
        {length > 550 ? (
          <section className="pdf-pane pdf-overflow">
            <h2>Choose a shorter section</h2>
            <p>
              This selection would make {length} nodes. Choose fewer pages or switch how the text is read
              to fit 300 nodes.
            </p>
            <button className="black" onClick={() => P('settings')}>
              Roadmap settings
            </button>
          </section>
        ) : (
          <Graph
            {...{ draft, group, select, edit, commit, source: focus, jump, add, layout, setLayout: L }}
          />
        )}
      </div>
      <div className="pdf-foot">
        <div className="pdf-buttons">
          <Info />
          <span>
            {totalLabel(draft.phases.length,'phase')} · {totalLabel(length-draft.phases.length,'quest')}
          </span>
          {draft.notes.length > 0 && (
            <button className="pdf-extra" onClick={() => P('notes')}>
              {totalLabel(draft.notes.length,'other line')}
            </button>
          )}
        </div>
        {error && <span role="alert">{error}</span>}
        <div className="pdf-buttons">
          <button className="outline-btn" onClick={cancel}>
            Cancel
          </button>
          <button className="black" onClick={() => P('review')}>
            Open in Studio <ArrowRight />
          </button>
        </div>
      </div>
      {panel === 'settings' && <SettingsPanel {...{ doc, draft, commit, close }} />}
      {panel?.p && (
        <Editor
          group={panel.p}
          item={panel.q}
          creating={!!panel.creating}
          draft={panel.creating || draft}
          {...{ commit, close }}
        />
      )}
      {panel === 'review' && (
        <Sheet title="Review import" close={close}>
          <p>
            {draft.title} · {totalLabel(draft.phases.length,'phase')} · {totalLabel(length-draft.phases.length,'quest')} · {totalLabel(bosses,'boss challenge')} · {totalLabel(draft.links.length,'phase link')}
          </p>
          <p>
            Check the grouping, deadlines and arrows against the PDF. Only the preview will be saved as a new Solo roadmap. The original PDF stays on this device.
          </p>
          {draft.mode!=='list'&&<p>Review flags can miss mistakes. Select a phase or a quest to highlight its source.</p>}
          {draft.empty.length > 0 && (
            <p role="alert">Skipped pages without readable text · {draft.empty.join(', ')}</p>
          )}
          <div className="pdf-choices">
            {issue.map((p) => (
              <div className="pdf-bar" key={p.id}>
                <button
                  onClick={() => {
                    select(p, null, true)
                    close()
                  }}
                >
                  <span>
                    {p.title}
                    <small>{p.review}</small>
                  </span>
                </button>
                <Tool
                  label={'Confirm ' + p.title}
                  icon={Check}
                  onClick={() =>
                    commit({
                      ...draft,
                      phases: draft.phases.map((t) => (p === t ? { ...t, review: '' } : t)),
                    })
                  }
                />
              </div>
            ))}
          </div>
          {draft.notes.length > 0 && (
            <button className="outline-btn" onClick={() => P('notes')}>
              Review {draft.notes.length} excluded {draft.notes.length===1?'line':'lines'}
            </button>
          )}
          <p>
            A phase without tasks gets one quest with the same title. You can continue editing in Studio.
          </p>
          {length > 300 ? (
            <p role="alert">Over 300 nodes. Reduce the page range in settings.</p>
          ) : (
            <button
              className="black"
              onClick={() => {
                close()
                launch()
              }}
            >
              Import as shown <ArrowRight />
            </button>
          )}
        </Sheet>
      )}
      {panel === 'notes' && (
        <Sheet title="Other PDF text" close={close}>
          <p>These lines are excluded from the map. Select one to locate it or use + to add it to a phase.</p>
          <label>
            Add to phase
            <Choice value={dest?.id} onChange={(e) => {R(e.target.value);assignTo('')}}>
              {draft.phases.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Add as
            <Choice value={target?.id||''} onChange={e=>assignTo(e.target.value)}>
              <option value="">New quest</option>
              {dest?.quests.map(q=><option key={q.id} value={q.id}>Checklist · {q.title}</option>)}
            </Choice>
          </label>
          <div className="pdf-choices">
            {draft.notes.map((a, i) => (
              <div className={'pdf-bar' + (focus === a ? ' focused' : '')} key={i}>
                <button
                  onClick={() => {
                    H(a)
                    T('pdf')
                    close()
                  }}
                >
                  <span><small>Page {a.page}</small>{a.text}</span>
                </button>
                <Tool
                  label={target?'Add to checklist':'Add as quest'}
                  icon={Plus}
                  onClick={() => {
                    commit(
                      {
                        ...draft,
                        phases: draft.phases.map((p) =>
                          p === dest ? { ...p, quests: target ? p.quests.map(q=>{
                            if(q!==target)return q
                            const copy={...q,steps:[...q.steps,a.text],fragments:[...q.fragments??[],a]}
                            const links=[...new Set([q.resource,...q.resources??[],a.url,...a.urls??[]].filter(Boolean))]
                            return {...copy,resource:links[0]??'',resources:links.slice(1)}
                          }) : [...p.quests, task(a.text, a, a.url)] } : p,
                        ),
                        notes: draft.notes.filter((n) => n !== a),
                      },
                      dest.id,
                    )
                    H(a)
                  }}
                />
              </div>
            ))}
          </div>
          <button className="black" onClick={close}>
            Done
          </button>
        </Sheet>
      )}
      {['discard', 'replace'].includes(panel) && (
        <Sheet title="Discard preview edits?" close={close}>
          <p>Your existing roadmaps will stay unchanged.</p>
          <button className="black" onClick={panel === 'discard' ? exit : replace}>
            Discard edits
          </button>
          <button onClick={close}>Keep editing</button>
        </Sheet>
      )}
    </div>
  )
}
export function PdfImport() {
  const { pdfFile, set, game } = useGame()
  const [doc, D] = useState(null),
    [status, S] = useState(''),
    [error, E] = useState('')
  const input = useRef(),
    job = useRef(),
    loaded = useRef()
  function reset() {
    job.current?.abort()
    loaded.current?.release()
    loaded.current = null
    D(null)
    S('')
    E('')
  }
  function exit() {
    reset()
    set({ dialog: '', pdfFile: null })
  }
  async function read(file) {
    if (!file) return
    reset()
    const ctrl = (job.current = new AbortController())
    S('Opening PDF…')
    const timer = setTimeout(() => {
      if (job.current === ctrl) {
        ctrl.abort()
        E('This PDF took too long to open. Try a smaller page range.')
        S('')
      }
    }, 120000)
    try {
      // Keep the PDF engine and worker out of startup, including on phones.
      const { readFile } = await import('./read').catch(() => {
        throw Error('The PDF reader couldn’t load. Reconnect and open this file again.')
      })
      if (ctrl.signal.aborted) return
      const result = await readFile(file, ctrl.signal, S)
      if (ctrl.signal.aborted) {
        result.release()
        return
      }
      loaded.current = result
      D(result)
    } catch (e) {
      if (!ctrl.signal.aborted) E(e.message || 'Unable to read that PDF.')
    } finally {
      clearTimeout(timer)
      if (job.current === ctrl) S('')
    }
  }
  useEffect(() => {
    if (pdfFile) read(pdfFile)
    return () => {
      job.current?.abort()
      loaded.current?.release()
    }
  }, [])
  useEffect(() => {
    if (doc) return
    window.addEventListener('questline:close-pdf', exit)
    return () => window.removeEventListener('questline:close-pdf', exit)
  }, [doc])
  if (doc) return <Workspace doc={doc} exit={exit} replace={reset} />
  return (
    <div
      className="pdf-view pdf-start"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!status) read(e.dataTransfer.files[0])
      }}
    >
      <div className="box">
        <FileUp size={34} />
        <h1>{status || 'Import PDF'}</h1>
        <p>
          {status
            ? 'Reading your document on this device.'
            : 'Drop a roadmap, syllabus or outline here. Compare the original with editable phases and quests before saving.'}
        </p>
        <input
          type="file"
          ref={input}
          hidden
          accept="application/pdf,.pdf"
          onChange={(e) => {
            read(e.target.files[0])
            e.target.value = ''
          }}
        />
        {!status && (
          <button className="black" onClick={() => input.current.click()}>
            <Upload />
            Choose PDF
          </button>
        )}
        {!status&&game.demo&&<button className="outline-btn" onClick={()=>read(samplePdf())}>Try sample PDF</button>}
        {error && <p role="alert">{error}</p>}
        <small>Text PDFs · 25 MB · 60 pages · Local only</small>
        {!status&&<p className="pdf-limit">Uses selectable text and page layout. Scans need OCR first. Check ambiguous links and unassigned lines in the preview.</p>}
        <button onClick={exit}>Cancel</button>
      </div>
    </div>
  )
}
