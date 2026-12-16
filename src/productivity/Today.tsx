import { useState } from 'react'
import { ArrowUpRight, Check, Timer, ArrowLeft, CalendarDays } from 'lucide-react'
import { useGame, multiplier } from '../store/useGameStore'
import { goalFor } from '../store/profile'
import { taskById, phaseOf } from '../components/map/tasks'
import { reward, completedToday, dueNow, requestTask, todayRows, locked } from './tasks'
import type { SkillNode, Roadmap } from '../types/game'
import { duration } from './time'
const tabs = ['Today', 'Overdue', 'Upcoming', 'Completed', 'Unscheduled'] as const
function matches(t: SkillNode, tab: (typeof tabs)[number]) {
  if (tab === 'Completed') return t.done
  if (tab === 'Today') return dueNow(t)
  if (t.done) return false
  if (tab === 'Unscheduled') return t.unscheduled
  if (t.unscheduled) return false
  return tab === 'Upcoming' ? t.due > 0 : t.due < 0
}
export function Today() {
  const { game: g, set } = useGame()
  const [tab, T] = useState<(typeof tabs)[number]>('Today')
  const all = todayRows(g),
    list = all
      .filter((r) => matches(r.task, tab))
      .sort((a, b) => Number(a.task.done) - Number(b.task.done) || a.task.due - b.task.due)
  const count = all.filter((r) => completedToday(r.map, r.task, g.lastDay)).length
  const focus = (g.focusLog ?? []).filter((v) => v.date === g.lastDay).reduce((n, v) => n + v.seconds, 0)
  function open(m: Roadmap, t: SkillNode) {
    const target = phaseOf(m, t.id)
    set({
      page: !target && t.kind === 'Quest' && m.nodes.some((v) => v.kind !== 'Quest') ? 'Studio' : 'Map',
      selected: t.id,
      game: { ...g, active: g.maps.indexOf(m) },
      jump: undefined,
      searchHit: { mapId: m.id, id: t.id, key: Date.now() },
    })
  }
  return (
    <div className="view ql-today">
      <div className="row">
        <button onClick={() => set({ page: 'Map', selected: '' })}>
          <ArrowLeft size={17} />
          Map
        </button>
        {g.profile.timer && (
          <button
            className="outline-btn"
            onClick={() => set({ dialog: 'focus', focusTarget: undefined })}
          >
            <Timer size={17} />
            {g.focus ? 'View focus' : 'Start focus'}
          </button>
        )}
      </div>
      <div className="today-head">
        <div>
          <small>
            {new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}
          </small>
          <h1>Today</h1>
        </div>
        <dl>
          <div>
            <dt>Done today</dt>
            <dd>{count}</dd>
          </div>
          <div>
            <dt>Daily XP</dt>
            <dd>
              {g.daily} / {goalFor(g)}
            </dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{duration(focus)}</dd>
          </div>
        </dl>
      </div>
      <div className="ql-segments">
        {tabs.map((v) => (
          <button key={v} aria-pressed={v === tab} onClick={() => T(v)}>
            {v} <code>{all.filter((r) => matches(r.task, v)).length}</code>
          </button>
        ))}
      </div>
      <section className="box">
        <div className="row">
          <h2>
            <CalendarDays size={17} /> {tab}
          </h2>
          <small>
            {tab === 'Today'
              ? list.filter((r) => r.task.done).length + ' / ' + list.length + ' done'
              : list.length + ' quests'}
          </small>
        </div>
        {!list.length && (
          <div className="today-empty">
            <b>
              {tab === 'Today' ? 'Nothing scheduled for today' : 'No ' + tab.toLowerCase() + ' quests'}
            </b>
            <p>
              {tab === 'Today'
                ? 'Check overdue or unscheduled quests, or set a due date in Studio.'
                : 'Only active roadmaps are included.'}
            </p>
          </div>
        )}
        {list.map(({ map, task: t }) => (
          <div className="today-task" key={map.id + '/' + t.id}>
            <button
              className="tick"
              role="checkbox"
              aria-checked={t.done}
              aria-label={(t.done ? 'Reopen ' : 'Complete ') + t.title}
              onClick={() => requestTask(map, t.id)}
            >
              {t.done && <Check />}
            </button>
            <button className="today-name" onClick={() => open(map, t)}>
              <b className={t.done ? 'line-through' : ''}>{t.title}</b>
              <span>
                {map.title}
                {t.challenge || t.kind === 'Boss' ? ' · Boss proof' : ''}
                {t.optional ? ' · Optional' : ''}
              </span>
            </button>
            <code>
              {!t.done && !t.unscheduled && t.due !== 0 && (
                <span>{t.due < 0 ? -t.due + 'd overdue' : 'In ' + t.due + 'd'}</span>
              )}
              {t.done ? 'Done · ' : ''}+{reward(map, t)?.xp ?? Math.round(t.xp * multiplier(g.streak))}{' '}
              XP
            </code>
            {!t.done && g.profile.timer && (
              <button
                title={'Focus on ' + t.title}
                onClick={() => set({ dialog: 'focus', focusTarget: { mapId: map.id, id: t.id } })}
              >
                <Timer size={18} />
              </button>
            )}
            <button title="Open on map" onClick={() => open(map, t)}>
              <ArrowUpRight size={17} />
            </button>
          </div>
        ))}
      </section>
      <p>Across active roadmaps · Daily XP cap 500</p>
    </div>
  )
}
export function Reopen() {
  const s = useGame(),
    ref = s.pendingTask,
    m = s.game.maps.find((v) => v.id === ref?.mapId),
    q = ref && m && taskById(m, ref.id)
  const close = () => s.set({ dialog: '', pendingTask: undefined })
  return (
    <>
      <small>{m?.title}</small>
      <h1>Reopen quest?</h1>
      <p>{q?.title}</p>
      <p>This reverses its XP and updates your progress. Published proof stays in the feed.</p>
      <div className="row">
        <button onClick={close}>Keep completed</button>
        <button
          className="black"
          disabled={!m || !!locked(m) || !q?.done}
          onClick={() => q && s.finish(q.id, undefined, undefined, m?.id)}
        >
          Reopen
        </button>
      </div>
    </>
  )
}
export function UndoTask() {
  const s = useGame(),
    ref = s.undoTask,
    m = s.game.maps.find((v) => v.id === ref?.mapId),
    q = ref && m && taskById(m, ref.id)
  if (!q?.done || !m || locked(m)) return null
  return <button onClick={() => s.finish(q.id, undefined, undefined, m.id)}>Undo</button>
}
