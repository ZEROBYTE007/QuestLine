import {reward,locked,requestTask,completePhase} from '../../productivity/tasks'
import {AnimatePresence,motion,useReducedMotion} from 'motion/react'
import {Check,ArrowRight,ChevronDown,Layers3,Database,CodeXml,Cloud,Crown,LockKeyhole} from 'lucide-react'
import {multiplier,useGame,active} from '../../store/useGameStore'
import type {SkillNode} from '../../types/game'
import {tasks} from './tasks'
export function PhaseNode({node:n,index,expanded,current,toggle}:{node:SkillNode;index:number;expanded:boolean;current:boolean;toggle:()=>void}){
 const {game,set,searchHit}=useGame(),m=active(game),isHit=(id:string)=>searchHit?.mapId===m.id&&searchHit.id===id,reduce=useReducedMotion()
 if(n.kind==='Boss')return <button className="boss-badge" onClick={()=>set({selected:n.id})}><span><Crown/><small>Boss</small><b>{n.title}</b>{n.done?<Check/>:<LockKeyhole/>}</span></button>
 const Icon=[Layers3,Database,CodeXml,Cloud][index%4],list=tasks(m,n),count=list.filter(t=>t.done).length,done=completePhase(list)
 return <div className={'chapter '+(expanded?'expanded ':'')+(current?'current ':'')+(done?'cleared':'')}>
 <button className="phase-face" aria-expanded={expanded} onClick={toggle} title={n.title}><div className="row"><Icon/><small>Phase {index+1}</small>{done?<Check className="stamp"/>:<ChevronDown className="arrow"/>}</div><b>{n.title}</b><div className="row"><code>{count} / {list.length} tasks</code>{done&&<ChevronDown className="arrow"/>}</div><div className="phase-meter"><motion.i initial={false} animate={{width:(count/Math.max(1,list.length))*100+'%'}}/></div></button>
 <AnimatePresence>{expanded&&<motion.div className="task-drawer nowheel nodrag nopan" initial={{height:0,opacity:0,clipPath:'inset(0 0 100% 0)'}} animate={{height:'auto',opacity:1,clipPath:'inset(0 0 0% 0)'}} exit={{height:0,opacity:0,clipPath:'inset(0 0 100% 0)',transition:{duration:.16}}} transition={{type:'spring',duration:reduce?0:.32,bounce:.04}}>
 {!list.length&&<p style={{padding:12}}>Connect a quest in Studio.</p>}{list.map((q,i)=><motion.div data-quest={q.id} className={'drawer-row'+(isHit(q.id)?' found-task':'')} key={q.id} initial={{opacity:0,y:-6}} animate={{opacity:1,y:0}} transition={{delay:reduce?0:Math.min(5,i)*.035,duration:.16}}>
 <button className="tick" role="checkbox"  aria-checked={q.done} aria-label={(q.done?'Reopen ':'Complete ')+q.title} disabled={!!locked(m)} title={locked(m)} onClick={()=>requestTask(m,q.id)}>{q.done&&<Check/>}</button>
 <button className="inspect-task" title={q.title} aria-label={'Inspect '+q.title} onClick={()=>set({selected:q.id})}><span className={q.done?'line-through':''}>{q.challenge?'Boss · ':''}{q.optional?'Optional · ':''}{q.title}</span><code>+{reward(m,q)?.xp??Math.round(q.xp*multiplier(game.streak))} XP</code><ArrowRight/></button>
 </motion.div>)}
 </motion.div>}</AnimatePresence></div>
}
