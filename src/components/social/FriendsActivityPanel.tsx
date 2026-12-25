import {useLive} from './live'
import {levelFor} from '../../store/profile'
import {athlete} from '../../race'
import {Badge,show as openHub} from '../../V5'
import {Award,MapPinned,Lightbulb,Flame,UsersRound,ArrowUpRight} from 'lucide-react'
import {active,rank,useGame} from '../../store/useGameStore'
import {CatAvatar} from '../cat/CatAvatar'
import {relative} from '../../data/social'
import {useSocial} from './useSocial'
export function Avatar({name,size=40,group=false}:{name:string;size?:number;group?:boolean}){const g=useGame(s=>s.game);const live=useLive()
 if(live){
   const peer=live.who(name)
   const cat=peer&&live.home.board?.cards[peer.code]?.summary.cat
   return <span className="social-avatar" style={{width:size,height:size}}>
     {group?<UsersRound/>:name==='You'?<CatAvatar mine size={size*.88}/>:cat?<CatAvatar preview={cat} size={size*.88}/>:<b>{peer?.name.slice(0,1).toUpperCase()}</b>}
   </span>
 }
 const player=athlete(g,name);return <span className="social-avatar" style={{width:size,height:size}}>{group?<UsersRound/>:name==='You'&&g.profile.usePhoto&&g.profile.photo?<img className="social-photo" src={g.profile.photo} alt={g.profile.name}/>:<CatAvatar mine={player.me} variant={player.variant} days={player.idleDays} size={size*.88}/>}</span>}
export function FriendsActivityPanel({show}:{show:(id:string)=>void}){
 const {game:g,set}=useGame(),{posts,activity}=useSocial()
 const events=posts.filter(p=>p.author!=='You'&&g.friends.includes(p.author)).map(p=>({id:p.id,name:p.author,time:p.time,text:p.id==='api'?'finished Boss: Deploy Live API (+500 XP)':p.id==='runner'?'started 0 to 5K Runner (90-day questline)':p.id==='tip'?'shared a resource tip on indexing':p.id==='wake'?'completed 2 quests':`posted proof for ${p.title}`,Icon:p.id==='runner'?MapPinned:p.id==='tip'?Lightbulb:p.id==='wake'?Flame:Award}))
 if(activity&&g.friends.includes(activity.name)) events.unshift({id:'move',name:activity.name,time:activity.time,text:'advanced to '+activity.title,Icon:MapPinned})
 return <div className="social-rail"><section className="sheet mini-profile"><button className="row" onClick={()=>set({page:'Profile'})}><Avatar name="You" size={52}/><span><b>{g.profile.name}</b><code>Lv. {levelFor(g)} • {rank(g.xp,g)}</code></span><ArrowUpRight/></button><button className="my-road" onClick={()=>set({page:'Map'})}>{active(g).title}</button><div className="row"><span>{g.squad.mode==='Solo'?'Play mode':'Group rank'}<b>{g.squad.mode==='Solo'?'Solo':'#'+(1+g.squad.members.filter(f=>f.xp>g.xp).length)}</b></span><span>Bosses cleared<b>{g.maps.reduce((a,m)=>a+m.nodes.filter(n=>(n.kind==='Boss'||n.challenge)&&n.done).length,0)}</b></span></div><Badge/></section>
 <section className="sheet activity"><h2 className="row">Friends&apos; activity <i/></h2><div>{!events.length&&<div className="empty-action">Your friends’ updates will appear here.<button className="outline-btn" onClick={()=>set({page:'Profile',profileTab:'Friends'})}>Add friend</button></div>}{events.map(({id,Icon,text,name,time})=><button key={id} onClick={()=>id==='wake'||id==='move'?openHub('player',name):show(id)}><Icon/><span><b>{name}</b> {text}<code>{relative(time)}{relative(time)!=='now'?' ago':''}</code></span></button>)}</div></section></div>
}
