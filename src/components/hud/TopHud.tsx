import {levelFor,goalFor} from '../../store/profile'
import {MiniClock} from '../../productivity/Focus'
import {CloudCheck,CloudAlert,LoaderCircle} from 'lucide-react'
import {Notice} from '../../V5'
import {Plus,Flame,Zap} from 'lucide-react'
import {CatAvatar} from '../cat/CatAvatar'
import {useGame,rank,multiplier} from '../../store/useGameStore'
import {TopNav} from '../layout/TopNav'
export function Meter({value}:{value:number}){return <span className="meter"><i style={{width:value+'%'}}/></span>}
export function TopHud(){const {game:g,set,page,saving,storageWarning}=useGame()
 const status=storageWarning?'Save failed':saving?'Saving':'Saved locally'
 const Icon=storageWarning?CloudAlert:saving?LoaderCircle:CloudCheck
return <><header><button className="brand" onClick={()=>set({page:'Map',selected:''})}><img src="./face.png" alt=""/>Questline</button><TopNav/><div className="actions"><span className="save-state" data-warning={!!storageWarning} role="status" title={storageWarning||status} aria-label={status}><Icon size={16}/><span>{status}</span></span><MiniClock/>{g.demo&&<button className="demo-chip" title="Exit demo" onClick={()=>set({dialog:'exit-demo'})}>Demo</button>}<Notice/><button className="black" onClick={()=>set({dialog:'architect'})}><Plus/>New Questline</button></div></header>
{page!=='Social'&&page!=='Profile'&&<div className="hud"><button onClick={()=>set({page:'Profile',selected:''})}><CatAvatar mine size={53} days={g.idleDays}/><div><div className="row"><b>Lv. {levelFor(g)}</b><code className="gold-count">{g.profile.coins} gold</code></div><Meter value={g.personal ? g.xp%500/5 : Math.min(100,g.daily*100/goalFor(g))}/></div></button>
<button onClick={()=>set({page:'Arena',selected:''})}><div className="season"><small>Spring Season</small><b>Day {g.day} / 90</b></div><img alt="" src="./laurel.png" className="laurel"/><div><div className="row"><b>{rank(g.xp,g)}</b><code>{g.xp%1200} / 1,200 XP</code></div><Meter value={g.xp%1200/12}/></div></button>
<button title="Open Today" aria-current={page==='Quests'?'page':undefined} aria-label="Daily XP · Open Today" onClick={()=>set({page:'Quests',selected:''})}><Zap/><div><div className="row"><b>Daily XP</b><code title="500 XP daily cap">{g.daily} / {goalFor(g)}</code></div><Meter value={Math.min(100,g.daily*100/goalFor(g))}/></div><code className="boost" title={`${g.streak} day streak`}><Flame/>{multiplier(g.streak)}x</code></button></div>}<TopNav mobile/></>}
