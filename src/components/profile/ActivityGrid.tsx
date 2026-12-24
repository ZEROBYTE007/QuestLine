import { useLayoutEffect, useRef, useState } from 'react'
import {duration,type SessionRecord} from '../../productivity/time'
import { activityYear, type ActivityDays } from '../../store/activity'

const month = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' })
const full = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
const millis = 86400000
const levels = ['No recorded activity', 'Under 100 XP', '100–249 XP', '250–499 XP', '500+ XP']

export function ActivityGrid({days,today,log=[],visitor=false}: {days:ActivityDays;today:number;log?:SessionRecord[];visitor?:boolean}) {
  const [focus,F]=useState(false)
  const minutes:Record<number,number>={}
  for(const v of log)minutes[v.date]=(minutes[v.date]||0)+v.seconds/60
  const total=log.reduce((a,v)=>a+v.seconds,0)
  const { cells, active, longest, totalXP, totalTasks } = activityYear(days, today)
  if(focus)for(const c of cells){
    const mins=minutes[c.date]||0
    c.level=mins>=120?4:mins>=60?3:mins>=25?2:mins?1:0
  }
  const offset = new Date(cells[0].date * millis).getUTCDay()
  const weeks = Math.ceil((offset + cells.length) / 7)
  const scroll = useRef<HTMLDivElement>(null)
  const [selected, select] = useState(today)
  const [hover, preview] = useState<number>()
  const current = cells.find(c => c.date === (hover ?? selected)) ?? cells[364]
  const sessions = focus ? log.filter((item) => item.date === selected).sort((a,b) => b.ended - a.ended) : []
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth
    select(today)
  }, [today])

  function describe(c: typeof current) {
    if(focus)return full.format(c.date*millis)+' · '+duration((minutes[c.date]||0)*60)+' focused'
    return full.format(c.date * millis) + ' · ' + (c.level
      ? c.xp + ' XP' + (c.tasks ? ' · ' + c.tasks + (c.tasks === 1 ? ' task' : ' tasks') : '')
      : levels[0])
  }
  return <section className="profile-panel activity-panel">
    <div className="row"><h2>Activity</h2><p>Last 365 days</p></div>
    {!visitor && <div className="focus-history"><div className="ql-segments"><button aria-pressed={!focus} onClick={()=>F(false)}>Quests</button><button aria-pressed={focus} onClick={()=>F(true)}>Focus</button></div><p>{duration(total)} focused all time</p></div>}
    <dl className="activity-stats" hidden={focus}>
      {Object.entries({'Active days':active,'Best streak':longest + (longest === 1 ? ' day' : ' days'),'Tasks done':totalTasks,'XP earned':totalXP}).map(([label,value]) =>
        <div key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>)}
    </dl>
    <div className="activity-scroll" ref={scroll}>
      <div className="activity-calendar" style={{gridTemplateColumns:'32px repeat('+weeks+', minmax(0,1fr))'}} onMouseLeave={() => preview(undefined)}>
        {['Mon','Wed','Fri'].map((d,i) => <span key={d} className="activity-weekday" style={{gridColumn:1,gridRow:i*2+3}}>{d}</span>)}
        {cells.map((c,i) => {
          const col = Math.floor((i+offset)/7)+2
          const row = (i+offset)%7+2
          const label = describe(c)
          return <button type="button" key={c.date} title={label} aria-label={label}
            className="activity-cell" data-level={c.level} data-current={current.date === c.date}
            style={{gridColumn:col,gridRow:row}} tabIndex={selected === c.date ? 0 : -1}
            onMouseEnter={() => preview(c.date)} onClick={() => select(c.date)}
            onFocus={() => {preview(undefined); select(c.date)}}
            onKeyDown={e => {
              const step = {ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[e.key]
              if (!step) return
              e.preventDefault()
              e.currentTarget.parentElement?.querySelectorAll('button')[i+step]?.focus()
            }} />
        })}
        {cells.map(({date},i) => {
          if (new Date(date*millis).getUTCDate() !== 1) return null
          const week = Math.floor((i+offset)/7)
          return week < weeks-1 && <span key={date} className="activity-month" style={{gridColumn:(week+2)+' / span 2',gridRow:1}}>{month.format(date*millis)}</span>
        })}
      </div>
    </div>
    <div className="activity-footer">
      <p>{describe(current)}</p>
      <div className="activity-key">Less{(focus?['No focus','Under 25 min','25–59 min','60–119 min','2 hours or more']:levels).map((label,i) => <i key={label} title={label} data-level={i}/>)}More</div>
    </div>
    {focus && <div className="focus-sessions">
      <small>{full.format(selected * millis)} · {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}</small>
      {sessions.map((session) => <div key={session.id}>
        <time>{new Date(session.ended).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}</time>
        <span>{session.label || 'Unlinked session'}</span>
        <code>{duration(session.seconds)}</code>
      </div>)}
    </div>}
  </section>
}
