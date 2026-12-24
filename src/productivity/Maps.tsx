import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Pencil,
  Trash2,
  ArrowRight,
  Search,
  Plus,
  Map as MapIcon,
  CalendarDays,
  Pause,
  Play,
} from 'lucide-react'
import { useGame, active } from '../store/useGameStore'
import { canEdit } from '../world'
import { Choice } from './Choice'
import { entries, live, locked, selectMap } from './tasks'
import type { Game, Roadmap } from '../types/game'
import { phaseOf, taskById } from '../components/map/tasks'

export function MapStatus() {
  const { game, save } = useGame()
  const map = active(game)
  const reason = locked(map)
  if (!reason) return null
  return (
    <div className="map-status">
      {map.paused ? <Pause /> : <CalendarDays />}
      {reason}
      {map.paused && (
        <button onClick={() => save({ maps: game.maps.map((m) => m === map ? { ...m, paused: false } : m) })}>
          <Play />Resume
        </button>
      )}
    </div>
  )
}

function progress(m: Roadmap) {
  const items = entries(m)
  return [locked(m), items.filter((t) => t.done).length + ' / ' + items.length + ' quests']
    .filter(Boolean)
    .join(' · ')
}
export function Switcher() {
  const { game: g, set } = useGame()
  return (
    <>
      <Choice
        aria-label="Switch questline"
        value={g.active}
        onChange={(e) =>
          e.target.value === 'manage' ? set({ dialog: 'manage' }) : selectMap(+e.target.value)
        }
      >
        {g.maps.map(
          (m, i) =>
            live(m) && (
              <option value={i} key={m.id} data-detail={progress(m)}>
                {m.title}
              </option>
            ),
        )}
        <option value="manage">Manage roadmaps</option>
      </Choice>
      <button
        className="map-search"
        aria-label="Search roadmap"
        title="Search roadmap (Ctrl+F)"
        onClick={() => set({ dialog: 'find' })}
      >
        <Search size={17} />
      </button>
      <MapStatus />
    </>
  )
}
export function EmptyMap() {
  const { set, game } = useGame()
  return (
    <section className="empty-maps box">
      <MapIcon />
      <h1>{game.maps.some(m=>m.archivedAt) ? 'No active roadmaps' : 'Start your first roadmap'}</h1>
      <p>Break a goal into steps, follow a 30-day checklist or join a friend.</p>
      <button className="black" onClick={() => set({ dialog: 'architect' })}>
        <Plus />
        New Questline
      </button>
      <button className="outline-btn" onClick={() => set({ page: 'Daily' })}>
        <CalendarDays/> Daily challenges
      </button>
      {!game.demo && <button className="outline-btn" onClick={()=>set({dialog:'friends'})}>Friends and shared roadmaps</button>}
      {game.maps.some((m) => m.archivedAt) && (
        <button className="outline-btn" onClick={() => set({ dialog: 'manage' })}>
          View archive
        </button>
      )}
    </section>
  )
}
type Operation = 'rename' | 'archive' | 'restore' | 'delete' | 'pause' | 'resume'
export function manage(g: Game, id: string, action: Operation, name = '') {
  const m = g.maps.find((v) => v.id === id)
  if (!m || m.vacant) throw Error('This roadmap is no longer available.')
  if (action === 'rename' && !name.trim()) throw Error('Enter a title.')
  if (action === 'delete' && !g.maps.some((v) => v !== m && !v.vacant))
    throw Error('Create another Questline before deleting your last roadmap.')
  const teams = { ...g.teams },
    chatLog = { ...g.chatLog }
  const owner = teams[id] || g.squad
  if (action === 'rename' && !canEdit({ ...g, squad: owner }))
    throw Error('You do not have edit access.')
  let maps = g.maps.map((v) => {
    if (v !== m) return v
    if (action === 'rename') return { ...m, title: name.trim() }
    if (action === 'pause' || action === 'resume') return { ...m, paused: action === 'pause' }
    return { ...m, archivedAt: action === 'archive' ? Date.now() : undefined }
  })
  if (action === 'delete') {
    maps = maps.filter((v) => v.id !== id)
    delete teams[id]
    if (!Object.values(teams).some((t) => t.code === owner.code)) delete chatLog[owner.code]
  }
  const stay = maps.findIndex((v) => v.id === active(g).id && live(v))
  const index =
    action === 'restore'
      ? maps.findIndex((v) => v.id === id)
      : stay >= 0
        ? stay
        : Math.max(0, maps.findIndex(live))
  let focus = g.focus
  if (focus?.target?.mapId === id) {
    if (action === 'archive' || action === 'delete' || action === 'pause')
      focus = { ...focus, target: undefined, label: undefined }
    if (action === 'rename')
      focus = { ...focus, label: (taskById(m, focus.target!.id)?.title ?? 'Quest') + ' · ' + name.trim() }
  }
  return {
    ...g,
    maps,
    teams,
    chatLog,
    active: index,
    focus,
  }
}
export function Manage() {
  const { game: g, set, notify } = useGame()
  const [archived, A] = useState(!live(active(g))),
    [action, F] = useState<Operation | ''>(''),
    [id, I] = useState(''),
    [name, N] = useState(''),
    [error, E] = useState('')
  const m = g.maps.find((v) => v.id === id)
  function commit(item: Roadmap, op: Operation) {
    try {
      const game = manage(g, item.id, op, name)
      set({
        game,
        selected: '',
        jump: undefined,
        searchHit: undefined,
        searchMatches: undefined,
        dialog: '',
        undoTask: undefined,
      })
      notify(
        (
          {
            rename: 'Roadmap renamed',
            archive: 'Roadmap archived',
            restore: 'Roadmap restored',
            delete: 'Roadmap deleted',
            pause: 'Roadmap paused',
            resume: 'Roadmap resumed',
          } as Record<string, string>
        )[op],
      )
    } catch (e) {
      E((e as Error).message)
    }
  }
  function ask(item: Roadmap, op: Operation) {
    I(item.id)
    F(op)
    N(item.title)
    E('')
  }
  const shown = g.maps.filter((v) => !v.vacant && !!v.archivedAt === archived)
  const last = g.maps.filter((v) => !v.vacant).length === 1
  return (
    <div className="ql-manage">
      {action && m ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            commit(m, action)
          }}
        >
          <h1>
            {action === 'delete'
              ? 'Delete roadmap?'
              : action === 'archive'
                ? 'Archive roadmap?'
                : 'Rename roadmap'}
          </h1>
          {action === 'rename' ? (
            <label>
              Roadmap title
              <input
                autoFocus
                value={name}
                maxLength={Math.max(m.imported ? 2000 : 90, m.title.length)}
                onChange={(e) => N(e.target.value)}
              />
            </label>
          ) : (
            <>
              <b>{m.title}</b>
              <p>
                {action === 'delete'
                  ? 'Permanently remove this map and its tasks from this profile? Earned XP and posted proofs stay. This cannot be undone.'
                  : 'Hide this map from Today and the switcher. Restore it with all its progress from Manage roadmaps.'}
              </p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button type="button" onClick={() => F('')}>
              Cancel
            </button>
            <button type="submit" className="black" disabled={action === 'rename' && !name.trim()}>
              {action === 'rename'
                ? 'Save name'
                : action === 'delete'
                  ? 'Delete permanently'
                  : 'Archive'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <h1>Manage roadmaps</h1>
          <div className="ql-segments">
            {['Active', 'Archived'].map((text, i) => (
              <button key={text} aria-pressed={archived === !!i} onClick={() => A(!!i)}>
                {text}
              </button>
            ))}
          </div>
          {!shown.length && <p>{archived ? 'Archived roadmaps will appear here with their progress.' : 'Restore a roadmap from Archived or create a new one.'}</p>}
          {shown.map((v) => (
            <div className="manage-item" key={v.id}>
              <button
                className="today-name"
                disabled={archived}
                onClick={() => selectMap(g.maps.indexOf(v))}
              >
                <b>{v.title}</b>
                <span>{archived ? 'Archived' : progress(v)}</span>
              </button>
              {!archived && <button title={(v.paused ? 'Resume ' : 'Pause ') + v.title}
                onClick={() => commit(v, v.paused ? 'resume' : 'pause')}>
                {v.paused ? <Play size={16} /> : <Pause size={16} />}
              </button>}
              <button title={'Rename ' + v.title} onClick={() => ask(v, 'rename')}
                disabled={!canEdit({ ...g, squad: g.teams?.[v.id] ?? g.squad })}>
                <Pencil size={16} />
              </button>
              {archived ? (
                <button title={'Restore ' + v.title} onClick={() => commit(v, 'restore')}>
                  <ArchiveRestore size={17} />
                </button>
              ) : (
                <button title={'Archive ' + v.title} onClick={() => ask(v, 'archive')}>
                  <Archive size={17} />
                </button>
              )}
              <button title={'Delete ' + v.title} disabled={last} onClick={() => ask(v, 'delete')}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          {last && shown.length > 0 && <p>Create another Questline before deleting your last roadmap.</p>}
          <button className="outline-btn" onClick={() => set({ dialog: 'architect' })}>
            <Plus />
            New Questline
          </button>
        </>
      )}
    </div>
  )
}
export function FindShortcut() {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const s = useGame.getState()
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 'f' ||
        e.altKey ||
        s.dialog ||
        s.setup ||
        s.qRequest ||
        !['Map', 'Studio'].includes(s.page) ||
        !live(active(s.game)) ||
        document.querySelector('dialog[open]')
      )
        return
      e.preventDefault()
      s.set({ dialog: 'find' })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return null
}
export function FindRoadmap() {
  const { game, set, page } = useGame(),
    map = active(game)
  const [value, V] = useState(''),
    [index, I] = useState(0),
    [kind, setKind] = useState('All')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => field.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [])
  const query = value.trim().toLowerCase()
  const results = useMemo(() => {
    const phases = map.nodes.filter((n) => n.kind === 'Phase')
    const nodes = new Set(map.nodes.map((n) => n.id))
    return [...phases, ...entries(map)].map((task) => {
      const phase = task.kind === 'Quest' ? phaseOf(map, task.id) : undefined
      const type = task.challenge ? 'Boss' : task.kind
      return {
        task, phase, type, title: task.title.toLowerCase(),
        nodeId: nodes.has(task.id) ? task.id : phase?.id ?? task.id,
      }
    })
  }, [map])
  const list = useMemo(() => results.filter((r) =>
    (kind === 'All' || r.type === kind) && r.title.includes(query)
  ), [results, kind, query])
  useEffect(() => {
    set({ searchMatches: query || kind !== 'All' ? list.map((r) => r.nodeId) : [] })
    return () => set({ searchMatches: undefined })
  }, [list, kind, query, set])
  useEffect(() => {
    I(0)
    document.getElementById('find-0')?.scrollIntoView?.({ block: 'nearest' })
  }, [list])
  function go(i: number) {
    const result = list[i]
    if (!result) return
    const { task: t, phase, nodeId } = result
    const orphan = t.kind === 'Quest' && !phase && map.nodes.some((v) => v.kind !== 'Quest')
    const studio = page === 'Studio' || orphan
    set({
      dialog: '',
      page: orphan ? 'Studio' : page,
      selected: studio || t.kind === 'Boss' ? t.id : '',
      searchHit: { mapId: map.id, id: studio ? nodeId : t.id, key: Date.now() },
    })
  }
  return (
    <div className="ql-find">
      <h1>Search roadmap</h1>
      <input
        ref={field}
        autoFocus
        role="combobox"
        aria-controls="find-results"
        aria-expanded="true"
        aria-activedescendant={list[index] ? 'find-' + index : undefined}
        aria-label="Search phases and quests"
        placeholder="Search phases, quests and bosses"
        value={value}
        onChange={(e) => {
          V(e.target.value)
          I(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            go(index)
          }
          if (list.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            const i = (index + (e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length
            I(i)
            document.getElementById('find-' + i)?.scrollIntoView?.({ block: 'nearest' })
          }
        }}
      />
      <div className="ql-segments" role="group" aria-label="Type of result">
        {['All', 'Phase', 'Quest', 'Boss'].map((label) =>
          <button key={label} aria-pressed={kind === label} onClick={() => {
            setKind(label)
            field.current?.focus()
          }}>{label}</button>)}
      </div>
      <small aria-live="polite">{list.length} {list.length === 1 ? 'result' : 'results'}</small>
      <div className="ql-results" id="find-results" role="listbox" aria-label="Roadmap results">
        {!list.length && <p>No matches. Try another title.</p>}
        {list.map(({ task: t, type, phase, title }, i) => {
          const start = title.indexOf(query)
          const end = start + query.length
          return (
          <button
            className="row"
            role="option"
            aria-selected={i === index}
            tabIndex={-1}
            key={t.id}
            id={'find-' + i}
            data-current={i === index}
            onClick={() => go(i)}
          >
            <span>
              {query ? <>{t.title.slice(0, start)}<mark>{t.title.slice(start, end)}</mark>{t.title.slice(end)}</> : t.title}
              <em>
                {type}
                {t.kind === 'Quest' ? ' · ' + (phase?.title || 'Unconnected') : ''}
                {t.done ? ' · Done' : ''}
              </em>
            </span>
            <ArrowRight size={15} />
          </button>
        )})}
      </div>
    </div>
  )
}
