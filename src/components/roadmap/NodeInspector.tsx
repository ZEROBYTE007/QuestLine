import {reward,locked,entries,requestTask} from '../../productivity/tasks'
import {MapStatus} from '../../productivity/Maps'
import type {Roadmap,SkillNode} from '../../types/game'
import {tasks} from '../map/tasks'
import {canEdit,link} from '../../world'
import {EditActions} from '../../store/history'
import {
  Check,
  ChevronRight, ListChecks, Timer,
  Crown,
  ExternalLink,
  Flame,
  X,
} from 'lucide-react'
import { active, useGame, multiplier } from '../../store/useGameStore'
import {taskById,phaseOf} from '../map/tasks'
import { Meter } from '../hud/TopHud'
function QuestList({map,quests}:{map:Roadmap;quests:SkillNode[]}) {
  const {game,set} = useGame()
  const reason = locked(map)
  return <div className="questlist">
    {quests.map((q) => {
      const xp = reward(map,q)?.xp ?? Math.round(q.xp * multiplier(game.streak))
      return <div className="task" key={q.id}>
        <button className="tick" role="checkbox" aria-checked={q.done}
          aria-label={(q.done?'Reopen ':'Complete ') + q.title}
          disabled={!!reason} title={reason} onClick={() => requestTask(map,q.id)}>
          {q.done && <Check />}
        </button>
        <button className="taskname" title={q.title} onClick={() => set({ selected: q.id })}>
          <b className={q.done ? 'line-through' : ''}>{q.challenge?'Boss · ':''}{q.title}</b>
          <small>
            {xp ? '+'+xp+' XP' : '0 XP'} · {q.done ? 'Done' : q.optional ? 'Optional' : q.unscheduled
              ? 'Open' : q.due < 0 ? `${-q.due}d overdue` : q.due ? `In ${q.due}d` : 'Today'}
          </small>
        </button>
      </div>
    })}
  </div>
}

export function NodeInspector({phaseId}: {phaseId?:string}) {
  const { game: g, page, selected, set, patch } = useGame(),
    m = active(g),
    n = taskById(m,selected),
    phases=m.nodes.filter(v=>v.kind==='Phase'),
    current=phases.find(v=>v.id===phaseId)??phaseOf(m,m.current)??phases.find(v=>!v.done)??phases[0],
    upcoming=phases.slice(phases.indexOf(current)+1).find(v=>!v.done),
    all=entries(m),
    byPhase = !!current && (page==='Map' || m.imported),
    quests = byPhase ? tasks(m,current) : all.filter(n=>n.kind==='Quest'),
    boss = m.nodes.find((n) => (n.kind === 'Boss'||n.challenge) && !n.done),
    edit = page === 'Studio' && canEdit(g),
    boost = multiplier(g.streak)
  return (
    <aside className="box inspector">
      <MapStatus />
      {n ? (
        <>
          <div className="row">
            <h2>{edit ? 'Edit node' : 'Node inspector'}</h2>
            <button
              aria-label="Close inspector"
              onClick={() => set({ selected: '' })}
            >
              <X />
            </button>
          </div>
          <small>
            {n.challenge?'Boss':n.kind} · +{reward(m,n)?.xp??Math.round(n.xp * boost)} XP
          </small>
          {n.source&&<small title={n.source.text}>{m.pdfName} · p. {n.source.page} {n.level} {n.optional?'· Optional':''}</small>}
          {edit && m.nodes.includes(n) ? (
            <>
              <label>
                Title
                <input
                  maxLength={n.source?Math.max(n.title.length,500):90}
                  value={n.title}
                  onChange={(e) => patch(n.id, { title: e.target.value })}
                />
              </label>
              <label>
                Base XP
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={n.xp}
                  onChange={(e) =>
                    patch(n.id, {
                      xp: Math.min(
                        500,
                        Math.max(0, Math.round(+e.target.value)),
                      ),
                    })
                  }
                />
              </label>
              <label>
                Prompt
                <textarea
                  value={n.prompt}
                  onChange={(e) => patch(n.id, { prompt: e.target.value })}
                />
              </label>
              {n.kind!=='Phase'&&<>
              <label className="step"><input type="checkbox" checked={!!n.optional} onChange={e=>patch(n.id,{optional:e.target.checked})}/> Optional quest</label>
              <label className="step"><input type="checkbox" checked={!!n.challenge} disabled={n.done} onChange={e=>patch(n.id,{challenge:e.target.checked})}/> Boss challenge · require proof</label>
              <label>Due in days · blank for none<input type="number" value={n.unscheduled?'':n.due} onChange={e=>patch(n.id,{due:Math.trunc(+e.target.value),unscheduled:e.target.value===''} )}/></label>
              <label>Checklist · one per line<textarea rows={3} value={n.steps.join('\n')} onChange={e=>{const steps=e.target.value.split('\n');patch(n.id,{steps,checked:steps.map((s,i)=>!!n.checked[i]&&s===n.steps[i])})}}/></label></>}
              <label>Resource link<input type="url" placeholder="https://" value={n.resource||''} onChange={e=>patch(n.id,{resource:e.target.value})}/></label><button className="black" onClick={() => set({ selected: '' })}>
                Done
              </button><EditActions node={n} map={m}/>
            </>
          ) : (
            <>
              <h3>{n.title}</h3>
              <p>{n.prompt}</p>
              {n.kind!=='Phase'&&!n.done&&!locked(m)&&g.profile.timer&&<button className="outline-btn" onClick={()=>set({dialog:'focus',focusTarget:{mapId:m.id,id:n.id}})}><Timer/>{g.focus?'View focus':'Focus on quest'}</button>}
              {n.kind!=='Phase'&&n.steps.map((step, i) => step.trim()&&(
                <label className="step" key={i}>
                  <input
                    type="checkbox"

                    disabled={n.done||m.paused||!!m.start&&new Date(m.start+'T00:00:00')>new Date()} checked={n.checked[i] || n.done}
                    onChange={() =>
                      patch(n.id, {
                        checked: n.steps.map((_, j) =>
                          i === j ? !n.checked[i] : n.checked[j],
                        ),
                      })
                    }
                  />
                  {step}
                </label>
              ))}
              <a
                target="_blank"
                rel="noreferrer"
                href={link(n.resource)||link(m.reference)||
                  'https://en.wikipedia.org/wiki/Special:Search?search=' +
                  encodeURIComponent(n.title)
                }
              >
                Learning resources <ExternalLink />
              </a>
              {n.kind==='Phase' && <QuestList map={m} quests={tasks(m,n)}/>}
              <button
                className={n.kind==='Phase' ? 'outline-btn' : 'black'}

                disabled={n.kind!=='Phase'&&!!locked(m)} title={locked(m)} onClick={() => n.kind==='Phase'?set({page:'Studio',selected:n.id}):requestTask(m,n.id)}
              >
                {n.kind==='Phase'?'Open in Studio':n.done
                  ? 'Undo completion'
                  : n.kind === 'Boss' || n.challenge
                    ? 'Upload Boss Proof'
                    : 'Complete ' + n.kind}
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <div className="row quests-heading">
            <h2><ListChecks/>{byPhase ? (phaseId || m.imported ? "Phase quests" : "Current phase") : "Roadmap quests"}</h2>
            <code>
              {quests.filter((q) => q.done).length} / {quests.length}
            </code>
          </div>
          {byPhase && <b className="phase-summary" title={current.title}>{current.title}</b>}
            {!quests.length && <div className="empty-action">
              {byPhase ? 'No quests in this phase.' : 'No quests yet.'}
              {canEdit(g) && (edit ? <p>Use + Quest to add a task, then connect it to a phase.</p> :
                <button className="outline-btn" onClick={() => set({page:'Studio', selected:''})}>Add quests in Studio</button>)}
            </div>}
          {quests.length > 0 && <QuestList map={m} quests={quests}/>}
          <div className="row">
            <span className="flex items-center gap-2">
              <Flame />
              {g.streak}-day streak
            </span>
            <code>{boost}x</code>
          </div>
          <div className="divider" />
          <small>Next milestone</small>
          {m.imported&&!boss?(upcoming?<button className="milestone" onClick={()=>set({selected:upcoming.id})}><Crown/><span><b>{upcoming.title}</b><small>Phase {phases.indexOf(upcoming)+1}</small></span><ChevronRight/></button>:<b>{current?.done?'Roadmap complete':'Final phase'}</b>):boss ? (
            <button
              className="milestone"
              onClick={() => set({ selected: boss.id })}
            >
              <Crown />
              <span>
                <b>{boss.title}</b>
                <small>Boss · +{Math.round(boss.xp * boost)} XP</small>
              </span>
              <ChevronRight />
            </button>
          ) : (
            <b>{m.nodes.some(node => node.kind === 'Boss' || node.challenge) ? 'All bosses cleared' : 'No boss challenge yet'}</b>
          )}
          <Meter
            value={
              (all.filter(n=>n.done).length*100)/Math.max(1,all.length)
            }
          />
          {g.profile.timer && <button className="black" disabled={!!locked(m)&&!g.focus} onClick={() => set({ dialog: 'focus',focusTarget:undefined })}>
            <Timer/>{g.focus?'View focus':'Start Focus'}
          </button>}
        </>
      )}
    </aside>
  )
}
