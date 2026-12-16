import {openPlayer} from '../../Lobby'
import {cats} from '../../world'
import {motion} from 'motion/react'
import type {XYPosition} from '@xyflow/react'
import {useGame} from '../../store/useGameStore'
import {CatAvatar} from './CatAvatar'
export function CatJumpOverlay({positions}:{positions:Record<string,XYPosition>}){
const {game:g,jump,wiggle}=useGame(),m=g.maps[g.active]
const chapters=m.nodes.filter(n=>n.kind!=='Quest')
const players=[{name:'You',spot:chapters.findIndex(n=>n.id===m.current),idleDays:g.idleDays},...(cats(g) as typeof g.squad.members)]
return <>{players.map(({name,spot,idleDays},i)=>{const n=chapters[spot]||chapters[0]||m.nodes[0],pos=positions[n.id];const moving=jump?.who===name&&jump.to===n.id;const prev=moving?positions[jump.from]:undefined;const dx=(prev?.x??pos.x)-pos.x,dy=(prev?.y??pos.y)-pos.y;const height=105+Math.abs(dy)/2;const group=players.filter(p=>p.spot===spot);const offset=(group.findIndex(p=>p.name===name)-(group.length-1)/2)*64
return <div key={name+(moving?jump.key:'')} className="rider" style={{left:pos.x+offset,top:pos.y-(n.kind==='Boss'?62:n.kind==='Phase'?38:34)}}>{prev&&<svg className="trail" width="1" height="1"><motion.path d={`M${dx} ${dy} Q${dx/2} ${dy/2-2*height} 0 0`} stroke="currentColor" strokeDasharray="4 6" strokeWidth="2" fill="none" initial={{opacity:1}} animate={{opacity:[1,1,0]}} transition={{times:[0,.42,1],duration:1.55}}/></svg>}
<motion.div className="jumper nopan nodrag" role="button" tabIndex={0} aria-label={'View '+name} onClick={()=>openPlayer(name)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openPlayer(name)}}} initial={false} animate={prev?{x:[dx,dx*.75,dx*.5,dx*.25,0,0],y:[dy,dy*.75-.75*height,dy*.5-height,dy*.25-.75*height,0,0],scaleY:[1,1.08,1,1.08,.76,1]}:{}} transition={{duration:.8,ease:'linear'}}><span className={i?'':'mine'}>{name}</span><motion.div animate={{rotate:wiggle===name?[0,-18,18,-15,15,0]:0}}><CatAvatar mine={name==='You'} days={idleDays} size={i?62:78} variant={i}/></motion.div></motion.div></div>})}</>}
