import {levelFor,levelProgress,goalFor} from '../../store/profile'
import {MiniClock} from '../../productivity/Focus'
import {CloudCheck,CloudAlert,LoaderCircle} from 'lucide-react'
import {Notice} from '../../V5'
import {Plus,Flame,Zap} from 'lucide-react'
import {CatAvatar} from '../cat/CatAvatar'
import {useGame,multiplier} from '../../store/useGameStore'
import {formatXP,rankInfo,seasonDays} from '../../store/season'
import {Crest} from '../profile/SeasonProgress'
import {TopNav} from '../layout/TopNav'
export function Meter({value}:{value:number}){return <span className="meter"><i style={{width:value+'%'}}/></span>}
export function TopHud(){const {game:g,set,page,saving,storageWarning,showRecap}=useGame()
 const info=rankInfo(g.xp)
 const status=storageWarning?'Save failed':saving?'Saving':'Saved locally'
 const Icon=storageWarning?CloudAlert:saving?LoaderCircle:CloudCheck
return <><header><button className="brand" onClick={()=>set({page:'Map',selected:''})}><img src="./face.png" alt=""/>Questline</button><TopNav/><div className="actions"><span className="save-state" data-warning={!!storageWarning} role="status" title={storageWarning||status} aria-label={status}><Icon size={16}/><span>{status}</span></span><MiniClock/>{g.demo&&<button className="demo-chip" title="Exit demo" onClick={()=>set({dialog:'exit-demo'})}>Demo</button>}<Notice/><button className="black" onClick={()=>set({dialog:'architect'})}><Plus/>New Questline</button></div></header>
{page!=='Daily'&&page!=='Social'&&page!=='Profile'&&<div className="hud"><button title={formatXP(g.lifetimeXp)+' lifetime XP'} onClick={()=>set({page:'Profile',profileTab:'Overview',selected:''})}><CatAvatar mine size={53} days={g.idleDays}/><div><div className="row"><b>Lv. {levelFor(g)}</b><code className="gold-count">{g.profile.coins} gold</code></div><Meter value={levelProgress(g)}/></div></button>
<button className="hud-rank" title="Season recap and ranks" onClick={()=>showRecap()}>
  <div className="season"><small>Season {g.seasonNumber}</small><b>Day {g.day} / {seasonDays}</b></div>
  <Crest xp={g.xp} size={50}/>
  <div><div className="row"><b>{info.name}</b>
    <code>{formatXP(g.xp)}{info.next && <span> / {formatXP(info.next.floor)}</span>} XP</code>
  </div><Meter value={info.progress}/></div>
</button>
<button title="Open Today" aria-current={page==='Quests'?'page':undefined} aria-label="Daily XP · Open Today" onClick={()=>set({page:'Quests',selected:''})}><Zap/><div><div className="row"><b>Daily XP</b><code title="500 XP daily cap">{g.daily} / {goalFor(g)}</code></div><Meter value={Math.min(100,g.daily*100/goalFor(g))}/></div><code className="boost" title={`${g.streak} day streak`}><Flame/>{multiplier(g.streak)}x</code></button></div>}<TopNav mobile/></>}
