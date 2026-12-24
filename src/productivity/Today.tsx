import { useState } from 'react'
import { backlog } from './challenges'
import { ArrowUpRight, Check, Timer, ArrowLeft, CalendarPlus, Map as MapIcon, FolderOpen, CalendarCheck } from 'lucide-react'
import { useGame } from '../store/useGameStore'
import { reviewOnly, xpLabel } from './tasks'
import { goalFor } from '../store/profile'
import { taskById, phaseOf } from '../components/map/tasks'
import { CatAvatar } from '../components/cat/CatAvatar'
import { reward, completedToday, dueNow, overdue, requestTask, todayRows, locked, canSchedule, moveToToday, openOnMap } from './tasks'
import type { Roadmap, SkillNode } from '../types/game'
import { duration, type Target } from './time'

const tabs = ['Today', 'Overdue', 'Upcoming', 'Completed', 'Unscheduled'] as const
type Tab = (typeof tabs)[number]
type Row = ReturnType<typeof todayRows>[number]

function matches({ map, task }: Row, tab: Tab, day: number) {
  if (tab === 'Completed') return task.done
  if (task.done) return tab === 'Today' && completedToday(map, task, day)
  if (tab === 'Today') return dueNow(task) || overdue(task)
  if (tab === 'Overdue') return overdue(task)
  if (tab === 'Unscheduled') return task.unscheduled
  return !task.unscheduled && task.due > 0
}

function taskDate(map: Roadmap, task: SkillNode, today: number) {
  if (task.done) {
    if (completedToday(map, task, today)) return 'Done today'
    const day = reward(map, task)?.day
    return day == null ? 'Completed' : 'Done ' + new Date(day * 86400000).toLocaleDateString('en', {
      month: 'short', day: 'numeric', timeZone: 'UTC',
    })
  }
  if (task.unscheduled) return 'No date'
  if (overdue(task)) return -task.due + (task.due === -1 ? ' day overdue' : ' days overdue')
  if (task.due === 1) return 'Tomorrow'
  return dueNow(task) ? 'Today' : 'In ' + task.due + ' days'
}

export function Today() {
  const { game: g, set, notify } = useGame()
  const [tab, selectTab] = useState<Tab>('Today')
  const daily=(g.challenges??[]).flatMap(c=>{
    const rows=c.days[g.lastDay-c.start]??[]
    const missed=backlog(c,g.lastDay).reduce((n,i)=>n+c.days[i].filter(t=>!t.done).length,0)
    if(!rows.length && !missed)return []
    return [{c,missed,done:rows.filter(t=>t.done).length,total:rows.length}]
  })
  const all = todayRows(g)
  const rows = (name: Tab) => all.filter((row) => matches(row, name, g.lastDay))
  const plan = rows('Today')
  const done = plan.filter(({ task }) => task.done).length
  const movable = rows('Overdue').filter(({ map }) => canSchedule(g, map)).length
  const list = rows(tab).sort((a, b) => {
    if (tab === 'Completed') return (reward(b.map, b.task)?.day ?? 0) - (reward(a.map, a.task)?.day ?? 0)
    return Number(a.task.done) - Number(b.task.done) || a.task.due - b.task.due
  })
  const groups = new Map<Roadmap, SkillNode[]>()
  for (const { map, task } of list) {
    if (!groups.has(map)) groups.set(map, [])
    groups.get(map)!.push(task)
  }
  const focus = (g.focusLog ?? []).filter((v) => v.date === g.lastDay).reduce((n, v) => n + v.seconds, 0)
  function schedule(target?: Target) {
    useGame.getState().roll()
    const { maps, count } = moveToToday(useGame.getState().game, target)
    if (!count) return
    useGame.getState().save({ maps })
    notify(count === 1 ? '1 quest moved to today' : count + ' quests moved to today')
    if (!target) selectTab('Today')
  }
  const goal = goalFor(g)
  return (
    <div className="view ql-today">
      <div className="row today-actions">
        <button onClick={() => set({ page: 'Map', selected: '' })}>
          <ArrowLeft size={17} /> Map
        </button>
        <button onClick={() => set({ page: 'Daily', selected: '' })}><CalendarCheck size={17} /> Daily challenges</button>
        <button title="Manage roadmaps" aria-label="Manage roadmaps" onClick={() => set({ dialog: 'manage' })}>
          <FolderOpen size={17} /><span>Manage roadmaps</span>
        </button>
        {g.profile.timer && (
          <button className="outline-btn" onClick={() => set({ dialog: 'focus', focusTarget: undefined })}>
            <Timer size={17} />{g.focus ? 'View focus' : 'Start focus'}
          </button>
        )}
      </div>
      <div className="today-head">
        <div className="today-title">
          <div className="today-cat"><CatAvatar mine days={g.idleDays} size={56} /></div>
          <div>
            <small>{new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
            <h1>Today</h1>
          </div>
        </div>
        <dl>
          <div><dt>{daily.length ? 'Map quests' : 'Quests done'}</dt><dd>{done} / {plan.length}</dd></div>
          <div><dt>Daily XP</dt><dd>{g.daily} / {goal}</dd></div>
          <div><dt>Focused</dt><dd>{duration(focus)}</dd></div>
        </dl>
      </div>
      {tab==='Today' && daily.length>0 && <section className="box today-dailies" aria-label="Daily challenges">
        <h2>Daily challenges</h2>
        {daily.map(({c,missed,done,total})=><button key={c.id} onClick={()=>{
          useGame.getState().save({activeChallenge:c.id,resume:{page:'Daily',challenge:c.id}})
          set({page:'Daily',selected:''})
        }}>
          <CalendarCheck size={18}/>
          <span><b>{c.name}</b><small>{c.category}{missed?' · '+missed+' in backlog':''}</small></span>
          <strong>{total ? done+' / '+total : 'Ended'}</strong>
          <ArrowUpRight size={16}/>
        </button>)}
      </section>}
      <div className="ql-segments" role="group" aria-label="Filter quests">
        {tabs.map((v) => (
          <button key={v} aria-pressed={v === tab} onClick={() => selectTab(v)}>
            {v} <code>{rows(v).length}</code>
          </button>
        ))}
      </div>
      {(tab === 'Today' || tab === 'Overdue') && movable > 0 && (
        <div className="today-carry">
          <span>{movable} overdue {movable === 1 ? 'quest' : 'quests'} you can reschedule</span>
          <button onClick={() => schedule()}><CalendarPlus size={16} />Move to today</button>
        </div>
      )}
      {!list.length && (
        <section className="box today-empty">
          <CalendarCheck />
          <b>{tab === 'Today' ? daily.length ? 'No roadmap quests due today' : 'You’re clear for today' : 'No ' + tab.toLowerCase() + ' quests'}</b>
          <p>{all.length ? 'Only active roadmaps are included.' : 'Create a roadmap, resume a paused one or add quests in Studio.'}</p>
          {tab === 'Today' && rows('Unscheduled').length > 0
            ? <button className="outline-btn" onClick={() => selectTab('Unscheduled')}>Plan unscheduled quests</button>
            : <button className="outline-btn" onClick={() => set({ page: 'Map', selected: '' })}>Open your map</button>}
        </section>
      )}
      {Array.from(groups, ([map, items]) => (
        <section className="box today-group" key={map.id}>
          <div className="row">
            <h2><button onClick={() => openOnMap(map)} title={map.title}><MapIcon size={17} /><span>{map.title}</span></button></h2>
            <small>{tab === 'Today'
              ? items.filter((t) => t.done).length + ' / ' + items.length + ' done'
              : items.length + (items.length === 1 ? ' quest' : ' quests')}</small>
          </div>
          {items.map((t) => {
            const ref = { mapId: map.id, id: t.id }
            const phase = phaseOf(map, t.id)
            const xp = xpLabel(g, map, t)
            return (
              <div className="today-task" key={t.id}>
                <button className="tick" role="checkbox" aria-checked={t.done}
                  aria-label={(t.done ? 'Reopen ' : 'Complete ') + t.title}
                  onClick={() => requestTask(map, t.id)}>
                  {t.done && <Check />}
                </button>
                <button className="today-name" onClick={() => openOnMap(map, t)} title={t.title}>
                  <b className={t.done ? 'line-through' : ''}>{t.title}</b>
                  <span>
                    <strong data-overdue={overdue(t)}>{taskDate(map, t, g.lastDay)}</strong>
                    {phase && ' · ' + phase.title}
                    {t.challenge || t.kind === 'Boss' ? ' · Boss proof' : ''}
                    {t.optional ? ' · Optional' : ''}
                  </span>
                </button>
                <code>{xp}</code>
                {!t.done && (tab === 'Upcoming' || tab === 'Unscheduled' || tab === 'Overdue') && canSchedule(g, map) && (
                  <button title={'Move to today · ' + t.title} onClick={() => schedule(ref)}><CalendarPlus size={17} /></button>
                )}
                {!t.done && g.profile.timer && (
                  <button title={g.focus ? 'View focus timer' : 'Focus on ' + t.title}
                    onClick={() => set({ dialog: 'focus', focusTarget: g.focus ? undefined : ref })}>
                    <Timer size={18} />
                  </button>
                )}
                <button title={'Open on map · ' + t.title} onClick={() => openOnMap(map, t)}><ArrowUpRight size={17} /></button>
              </div>
            )
          })}
        </section>
      ))}
      <p>Across active roadmaps · {g.daily >= goal ? 'Daily goal reached' : (goal - g.daily) + ' XP to your goal'} · Daily cap 500 XP</p>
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
      <p>{q && m && reviewOnly(s.game, m, q)
        ? 'You can practice this quest again. Its original XP stays on record and repeating it earns no extra XP.'
        : 'This reverses today’s XP and updates your progress. Published proof stays in the feed.'}</p>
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
