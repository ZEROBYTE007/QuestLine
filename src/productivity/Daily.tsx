import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight, Award, BookOpen, Check, Code2, Dumbbell,
  Inbox, Lock, Palette, Pencil, Plus, Tags, Trash2, Trophy, X,
} from 'lucide-react'
import { CatAvatar } from '../components/cat/CatAvatar'
import { useGame } from '../store/useGameStore'
import { awardProfile } from '../store/profile'
import { Choice } from './Choice'
import {
  backlog, createChallenge, progress, replaceDay, toggleDailyTask, lengthInDays,
  type Challenge, type DailyTask,
} from './challenges'

const categories = [
  { label: 'Fitness', icon: Dumbbell, title: 'Morning movement', tasks: ['Walk for 20 minutes', 'Stretch for 5 minutes'] },
  { label: 'Academics', icon: BookOpen, title: 'Exam prep', tasks: ['Review flashcards', 'Solve five practice questions'] },
  { label: 'Tech', icon: Code2, title: 'Learn Python', tasks: ['Read a lesson', 'Solve one coding problem'] },
  { label: 'Creative', icon: Palette, title: 'Daily sketchbook', tasks: ['Sketch for 15 minutes', 'Save a reference for tomorrow'] },
  { label: 'Custom', icon: Tags, title: 'My daily routine', tasks: ['Read ten pages', 'Write one reflection'] },
]
const date = (day: number) => new Date(day * 86400000).toLocaleDateString('en', {
  month: 'short', day: 'numeric', timeZone: 'UTC',
})
const emptyRow = () => ({ title: '', done: false })
const filled = (tasks: DailyTask[]) => tasks.filter(t => t.title.trim()).map(t => ({ ...t, title: t.title.trim() }))

function TaskEditor({ tasks, change, placeholder }: {
  tasks: DailyTask[]; change: (rows: DailyTask[]) => void; placeholder: string
}) {
  const list = useRef<HTMLDivElement>(null)
  function add() {
    const blank = tasks.findIndex(t => !t.title.trim())
    if (blank < 0) change([...tasks, emptyRow()])
    requestAnimationFrame(() => list.current?.querySelectorAll('input')[blank < 0 ? tasks.length : blank]?.focus())
  }
  return <div ref={list} className="dc-editor">
    {tasks.map((task, i) => <div className="dc-field" key={i}>
      <span className="dc-circle">{task.done && <Check size={13}/>}</span>
      <input aria-label={'Task ' + (i + 1)} value={task.title} maxLength={150} disabled={task.done}
        placeholder={i ? 'Another task' : placeholder}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (i === tasks.length - 1) add()
            else list.current?.querySelectorAll('input')[i + 1]?.focus()
          }
        }}
        onChange={e => change(tasks.map((t, j) => i === j ? { ...t, title: e.target.value } : t))}/>
      {!task.done && tasks.length > 1 && <button type="button" aria-label={'Remove task ' + (i + 1)}
        onClick={() => change(tasks.filter((_, j) => i !== j))}><X size={16}/></button>}
    </div>)}
    <button className="dc-link" type="button" onClick={add}><Plus size={17}/> Add task</button>
  </div>
}

function Badges({ challenge }: { challenge?: Challenge }) {
  const stats = challenge && progress(challenge)
  return <section className="dc-card dc-badges" aria-label="Challenge badges">
    <h2>Milestones</h2>
    {[
      { name: 'Finish', icon: Award, goal: 80, earned: stats?.finish },
      { name: 'Accomplishment', icon: Trophy, goal: 100, earned: stats?.accomplishment },
    ].map(({ name, icon: Icon, goal, earned }) =>
      <div key={name} data-earned={!!earned}>
        <span><Icon size={22}/></span>
        <b>{name} · {goal}%</b>
        {earned ? <Check aria-label="Earned"/> : <Lock size={14} aria-label="Locked"/>}
      </div>)}
  </section>
}

function Overview({ start, challenge, selected, select }: {
  start: number; challenge?: Challenge; selected?: number; select?: (day: number) => void
}) {
  const today = useGame(s => s.game.lastDay)
  const stats = challenge && progress(challenge)
  return <div className="dc-side">
    <section className="dc-card dc-summary">
      <div className="dc-pair">
        <div><h2>30-day progress</h2><p>{date(start)} – {date(start + lengthInDays - 1)}</p></div>
        <CatAvatar mine size={68}/>
      </div>
      {stats && <>
        <div className="dc-pair dc-count" aria-live="polite"><span>{stats.done} of {stats.total} tasks</span><b>{stats.percent}%</b></div>
        <progress max={stats.total} value={stats.done} aria-label="Challenge progress"/>
      </>}
      <div className="dc-grid" aria-label="Challenge days">
        {Array.from({ length: lengthInDays }, (_, i) => {
          const tasks = challenge?.days[i]
          const done = tasks?.every(t => t.done)
          const missed = tasks && start + i < today && !done
          const status = done ? 'Done' : missed ? 'Backlog' : start + i === today ? 'Today' : 'Planned'
          return <button key={i} disabled={!select} data-status={status} aria-pressed={selected === i}
            aria-current={start + i === today ? 'date' : undefined} title={date(start + i) + ' · ' + status}
            aria-label={'Day ' + (i + 1) + ', ' + date(start + i) + ', ' + status} onClick={() => select?.(i)}>
            {i + 1}
          </button>
        })}
      </div>
      {!challenge && <p>Missed tasks go to Backlog. Each day starts fresh.</p>}
    </section>
    <Badges challenge={challenge}/>
  </div>
}

function NewChallenge({ cancel, create }: { cancel?: () => void; create: (c: Challenge) => void }) {
  const today = useGame(s => s.game.lastDay)
  const [category, choose] = useState(categories[0])
  const [custom, setCustom] = useState('')
  const [name, setName] = useState('')
  const [tasks, change] = useState([emptyRow()])
  const label = category.label === 'Custom' ? custom.trim() : category.label
  const ready = name.trim() && label && filled(tasks).length > 0
  return <div className="dc-layout">
    <form onSubmit={e => {
      e.preventDefault()
      if (!ready) return
      useGame.getState().roll()
      create(createChallenge(name, label, useGame.getState().game.lastDay, filled(tasks).map(t => t.title)))
    }}>
      <div className="dc-heading">
        <h1>30-day challenge</h1>
        <p>Choose a category and build a daily checklist.</p>
      </div>
      <fieldset>
        <legend>Category</legend>
        <div className="dc-categories">
          {categories.map(item => <button type="button" key={item.label} aria-pressed={category === item}
            onClick={() => choose(item)}><item.icon size={18}/>{item.label}</button>)}
        </div>
        {category.label === 'Custom' && <input className="dc-input" aria-label="Custom category" value={custom}
          placeholder="Your category" maxLength={32} onChange={e => setCustom(e.target.value)}/>}
      </fieldset>
      <label>Challenge name<input className="dc-input" value={name} maxLength={70}
        onChange={e => setName(e.target.value)} placeholder={category.title}/></label>
      <div className="dc-pair"><b>Daily tasks</b>
        {!filled(tasks).length && <button className="dc-link" type="button" onClick={() => {
          if (!name.trim()) setName(category.title)
          change(category.tasks.map(title => ({ title, done: false })))
        }}>Use example</button>}
      </div>
      <TaskEditor tasks={tasks} change={change} placeholder={category.tasks[0]}/>
      <p>These tasks repeat daily. You can edit each day separately.</p>
      <div className="dc-actions">
        {cancel && <button type="button" onClick={cancel}>Cancel</button>}
        <button type="submit" className="black" disabled={!ready}>Start challenge <ArrowRight size={17}/></button>
      </div>
    </form>
    <Overview start={today}/>
  </div>
}

type View = 'Today' | 'Backlog' | number

function Checklist({ challenge: c, remove, create, picker }: {
  challenge: Challenge; remove: () => void; create: () => void; picker?: React.ReactNode
}) {
  const { game, notify } = useGame()
  const today = game.lastDay
  const current = today - c.start
  const ended = current >= lengthInDays
  const target=useGame(s=>s.dailyBacklog)
  const [view, show] = useState<View>(()=>target===c.id ? 'Backlog' : 'Today')
  useEffect(()=>{
    if(target){
      show(target===c.id?'Backlog':'Today')
      useGame.getState().set({dailyBacklog:undefined})
    }
  },[c.id,target])
  const [edit, setEdit] = useState<DailyTask[]>()
  const [confirm, ask] = useState(false)
  const [lastDone, remember] = useState<{ day: number; row: number }>()
  const missed = backlog(c, today)
  const pending = missed.reduce((n, i) => n + c.days[i].filter(t => !t.done).length, 0)
  const index = typeof view === 'number' ? view : view === 'Today' ? current : -1
  const tasks = c.days[index]
  const complete = progress(c).accomplishment
  function select(v: View) {
    setEdit(undefined)
    ask(false)
    remember(undefined)
    show(v)
  }
  function update(transform: (challenge: Challenge, now: number) => Challenge) {
    const state = useGame.getState()
    state.roll()
    const g = useGame.getState().game
    const old = g.challenges?.find(item => item.id === c.id)
    if (!old || old !== c || today !== g.lastDay) return notify('Your list changed. Check it and try again.')
    const next = transform(old, g.lastDay)
    const updated = awardProfile({ ...g, challenges: g.challenges!.map(item => item === old ? next : item) })
    state.save({ resume:{page:'Daily',challenge:c.id,backlog:view==='Backlog'}, challenges: updated.challenges, profile: updated.profile, seasonGold: updated.seasonGold })
    const earned = updated.profile.badges.filter(b => !g.profile.badges.includes(b))
    if (earned.length && g.profile.achievementAlerts) notify(earned.join(' & ') + ' badge earned!')
  }
  function list(day: number, onlyMissed = false) {
    const rows = c.days[day]
    const done = rows.filter(t => t.done).length
    const future = day > current
    return <section className="dc-list" key={day}>
      <div className="dc-pair">
        <h2>{onlyMissed ? 'Day ' + (day + 1) + ' · ' + date(c.start + day) :
          day === current ? 'Today’s tasks' : future ? 'Planned tasks' : 'Day ' + (day + 1) + ' tasks'}</h2>
        {onlyMissed ? <button className="dc-link" onClick={() => select(day)}>View day</button> :
          <strong aria-live="polite">{done} / {rows.length}</strong>}
      </div>
      {!onlyMissed && (rows.length <= 20 ?
        <div className="dc-segments" aria-hidden="true">
          {rows.map((_, i) => <i key={i} data-filled={i < done}/>)}
        </div> : <progress max={rows.length} value={done} aria-label="Day progress"/>)}
      {rows.map((t, i) => onlyMissed && t.done ? null :
        <button key={i} className="dc-task" role="checkbox" aria-checked={t.done} disabled={future}
          onClick={() => {
            update((old, now) => toggleDailyTask(old, day, i, now))
            if (onlyMissed) remember({ day, row: i })
          }}>
          <span className="dc-circle">{t.done && <Check size={15} strokeWidth={3}/>}</span>
          <span>{t.title}</span>
        </button>)}
      {!onlyMissed && day >= current && <div className="dc-pair dc-edit">
        <button className="dc-link" onClick={() => setEdit(rows)}><Pencil size={14}/> Edit list</button>
        {future ? <p>Opens {date(c.start + day)}</p> : done === rows.length && <p>All done today!</p>}
      </div>}
    </section>
  }
  const displayDay = tasks ? index : current
  const heading = tasks ? new Date((c.start + index) * 86400000).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC',
  }) : view === 'Backlog' ? 'Backlog' : 'Challenge summary'
  return <div className="dc-layout dc-active">
    <div className="dc-pair dc-toolbar">
      <div className="dc-heading">
        <div className="dc-context">
          <span>Daily challenges</span>
          <div className="dc-selection">
            {picker ? <><h1 className="sr-only">{c.name}</h1>{picker}</> : <h1>{c.name}</h1>}
            <button className="dc-remove" title="Delete challenge" aria-label={'Delete challenge: ' + c.name}
              aria-expanded={confirm} onClick={() => ask(!confirm)}><Trash2/>Delete</button>
          </div>
        </div>
        <div className="dc-date"><strong>{heading}</strong>
          <span>{displayDay >= lengthInDays ? '30 days ended' : 'Day ' + (displayDay + 1) + ' of 30'}</span>
          <small>{c.category}</small>
        </div>
      </div>
      <button className="dc-new" onClick={create}><Plus/> New challenge</button>
    </div>
    {confirm && <section className="dc-card dc-delete" aria-label="Confirm deletion">
      <b>Delete “{c.name}” and its backlog?</b><p>Earned profile badges stay. This can’t be undone.</p>
      <div className="dc-actions"><button autoFocus onClick={() => ask(false)}>Cancel</button>
        <button className="black" onClick={remove}>Delete challenge</button></div>
    </section>}
    <div className="dc-card dc-checklist">
      <div className="dc-tabs" role="group" aria-label="Daily lists">
        <button aria-pressed={view === 'Today'} onClick={() => select('Today')}>{ended ? 'Summary' : 'Today'}</button>
        <button aria-pressed={view === 'Backlog'} onClick={() => select('Backlog')}>Backlog <span>{pending}</span></button>
      </div>
      {edit && tasks ? <section>
        <div className="dc-pair"><h2>Edit day {index + 1}</h2><p>{date(c.start + index)}</p></div>
        <TaskEditor tasks={edit} change={setEdit} placeholder="Task name"/>
        <p>Changes apply to this day only.</p>
        <div className="dc-actions"><button onClick={() => setEdit(undefined)}>Cancel</button>
          <button className="black" disabled={!filled(edit).length} onClick={() => {
            update((old, now) => replaceDay(old, index, filled(edit), now))
            setEdit(undefined)
          }}>Save changes</button></div>
      </section> : view === 'Backlog' ? <>
        {lastDone && c.days[lastDone.day]?.[lastDone.row]?.done &&
          <div className="dc-pair" role="status">
            <p>Completed a task from day {lastDone.day + 1}.</p>
            <button className="dc-link" onClick={() => {
              update((old, now) => toggleDailyTask(old, lastDone.day, lastDone.row, now))
              remember(undefined)
            }}>Undo</button>
          </div>}
        {pending ? <><p>Finish missed tasks here. They still count toward both badges.</p>
          {missed.map(i => list(i, true))}</> :
          <div className="dc-empty"><Inbox/><h2>Backlog clear</h2><p>Any tasks you miss will appear here.</p></div>}
      </> : tasks ? list(index) :
        <div className="dc-empty"><Trophy/><h2>{complete ? 'Every task complete!' : 'Your 30 days are up'}</h2>
          {pending > 0 && <button className="dc-link" onClick={() => select('Backlog')}>Finish {pending} remaining in Backlog <ArrowRight/></button>}
        </div>}
    </div>
    <Overview start={c.start} challenge={c} selected={index} select={i => {
      select(i === current ? 'Today' : i)
      window.scrollTo(0, 0)
    }}/>
  </div>
}

export function Daily() {
  const { game, save, newChallenge, set } = useGame()
  const challenges = game.challenges ?? []
  const selected = challenges.find(c => c.id === game.activeChallenge) ?? challenges[0]
  const [creating, start] = useState(!!newChallenge)
  useEffect(() => {
    if (newChallenge) {
      start(true)
      set({ newChallenge: false })
    }
  }, [newChallenge, set])
  return <div className="view dc">
    {!selected || creating ? <NewChallenge cancel={selected ? () => start(false) : undefined} create={c => {
      save({ challenges: [c, ...challenges], activeChallenge:c.id, resume:{page:'Daily',challenge:c.id} })
      start(false)
      window.scrollTo(0, 0)
    }}/> : <Checklist key={selected.id + ':' + game.lastDay} challenge={selected}
      create={() => start(true)}
      picker={challenges.length > 1 ? <Choice aria-label="Choose challenge" value={selected.id} onChange={e => save({activeChallenge:e.target.value,resume:{page:'Daily',challenge:e.target.value}})}>
        {challenges.map(c => <option value={c.id} key={c.id}>{c.name} · {c.category} · {date(c.start)}</option>)}
      </Choice> : undefined}
      remove={() => {
        const remaining=challenges.filter(c=>c!==selected)
        save({ challenges:remaining, activeChallenge:remaining[0]?.id })
      }}/>}
  </div>
}
