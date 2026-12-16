import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Pencil,
  Trash2,
  ArrowRight,
  Search,
  Plus,
  Map as MapIcon,
  FolderOpen,
} from 'lucide-react'
import { useGame, active } from '../store/useGameStore'
import { createId } from '../lib/id'
import { canEdit, team } from '../world'
import { Choice } from './Choice'
import { entries, live, locked, selectMap } from './tasks'
import type { Game, Roadmap } from '../types/game'
import { phaseOf } from '../components/map/tasks'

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
    </>
  )
}
export function EmptyMap() {
  const { set, game } = useGame()
  return (
    <section className="empty-maps box">
      <MapIcon />
      <h1>No active roadmaps</h1>
      <p>Create a Questline or return to an archived one.</p>
      <button className="black" onClick={() => set({ dialog: 'architect' })}>
        <Plus />
        New Questline
      </button>
      {game.maps.some((m) => m.archivedAt) && (
        <button className="outline-btn" onClick={() => set({ dialog: 'manage' })}>
          View archive
        </button>
      )}
    </section>
  )
}
type WithTeams = Game & { teams: Record<string, Game['squad']> }
export function manage(g: Game, id: string, action: string, name = '') {
  const s = g as WithTeams,
    m = g.maps.find((v) => v.id === id)
  if (!m || m.vacant) throw Error('This roadmap is no longer available.')
  if (action === 'rename' && !name.trim()) throw Error('Enter a title.')
  const teams = { ...s.teams },
    chatLog = { ...s.chatLog }
  const owner = teams[id] || g.squad
  if (action === 'rename' && !canEdit({ ...g, squad: owner }))
    throw Error('You do not have edit access.')
  let maps = g.maps.map((v) =>
    v !== m
      ? v
      : action === 'rename'
        ? { ...m, title: name.trim() }
        : { ...m, archivedAt: action === 'archive' ? Date.now() : undefined },
  )
  if (action === 'delete') {
    maps = maps.filter((v) => v.id !== id)
    delete teams[id]
    if (!Object.values(teams).some((t) => t.code === owner.code)) delete chatLog[owner.code]
  }
  if (!maps.length) {
    const blank: Roadmap = {
      title: 'No active roadmaps',
      vacant: true,
      id: createId(),
      hours: 0,
      days: 90,
      category: 'Academics',
      level: 'Beginner',
      nodes: [],
      edges: [],
      current: '',
    }
    maps = [blank]
    teams[blank.id] = team()
  }
  const stay = maps.findIndex((v) => v.id === active(g).id && live(v))
  const index =
    action === 'restore'
      ? maps.findIndex((v) => v.id === id)
      : stay >= 0
        ? stay
        : Math.max(0, maps.findIndex(live))
  const unlink = (action === 'archive' || action === 'delete') && g.focus?.target?.mapId === id
  return {
    ...s,
    maps,
    teams,
    chatLog,
    active: index,
    focus: unlink ? { ...g.focus!, target: undefined, label: undefined } : g.focus,
  }
}
export function Manage() {
  const { game: g, set, notify } = useGame()
  const [archived, A] = useState(!live(active(g))),
    [action, F] = useState(''),
    [id, I] = useState(''),
    [name, N] = useState(''),
    [error, E] = useState('')
  const m = g.maps.find((v) => v.id === id)
  function commit(item: Roadmap, op: string) {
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
          } as Record<string, string>
        )[op],
      )
    } catch (e) {
      E((e as Error).message)
    }
  }
  function ask(item: Roadmap, op: string) {
    I(item.id)
    F(op)
    N(item.title)
    E('')
  }
  const shown = g.maps.filter((v) => !v.vacant && !!v.archivedAt === archived)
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
                maxLength={Math.max(160, m.title.length)}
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
          {!shown.length && <p>No {archived ? 'archived' : 'active'} roadmaps.</p>}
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
              <button title={'Rename ' + v.title} onClick={() => ask(v, 'rename')}>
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
              <button title={'Delete ' + v.title} onClick={() => ask(v, 'delete')}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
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
    [index, I] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => field.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [])
  const query = value.trim().toLowerCase()
  const list = [...map.nodes.filter((n) => n.kind === 'Phase'), ...entries(map)].filter((n) =>
    n.title.toLowerCase().includes(query),
  )
  const ids = list.map((v) => v.id)
  useEffect(() => {
    set({ searchMatches: query ? ids : [] })
    return () => set({ searchMatches: undefined })
  }, [query, map.id])
  function go(i: number) {
    const t = list[i]
    if (!t) return
    const phase = phaseOf(map, t.id)
    const orphan = t.kind === 'Quest' && !phase && map.nodes.some((v) => v.kind !== 'Quest')
    const id = page === 'Studio' && !map.nodes.includes(t) && phase ? phase.id : t.id
    set({
      dialog: '',
      page: orphan ? 'Studio' : page,
      selected: '',
      searchHit: { mapId: map.id, id, key: Date.now() },
    })
  }
  return (
    <div className="ql-find">
      <h1>Search roadmap</h1>
      <input
        ref={field}
        autoFocus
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
      <small>{list.length} results</small>
      <div className="ql-results">
        {!list.length && <p>No matches. Try another title.</p>}
        {list.map((t, i) => (
          <button
            className="row"
            key={t.id}
            id={'find-' + i}
            data-current={i === index}
            onClick={() => go(i)}
          >
            <span>
              {t.title}
              <em>
                {t.kind}
                {t.kind === 'Quest' ? ' · ' + (phaseOf(map, t.id)?.title || 'Unconnected') : ''}
              </em>
            </span>
            <ArrowRight size={15} />
          </button>
        ))}
      </div>
    </div>
  )
}
