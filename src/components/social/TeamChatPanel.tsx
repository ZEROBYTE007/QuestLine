import {useLive} from './live'
import {presence} from '../../store/profile'
import {show} from '../../V5'
import {useState} from 'react'
import {ChevronsUpDown,Maximize2,Minus,Plus} from 'lucide-react'
import {AnimatePresence} from 'motion/react'
import {Avatar} from './FriendsActivityPanel'
import {FullscreenWhatsAppChat} from './FullscreenWhatsAppChat'
import {Conversation} from './Conversation'
import {openThread,useSocial} from './useSocial'
import type {Thread} from '../../data/social'
import {useGame,active} from '../../store/useGameStore'
export function ChatIdentity({thread:t,full=false}:{thread:Thread;full?:boolean}){
 const g=useGame(s=>s.game),f=g.squad.members.find(p=>p.name===t.id),n=f&&active(g).nodes[f.spot]
 const typing = useGame(s=>s.typingFrom===t.id)
 const live=useLive()
 if(live){
   const r=live.room
   const subtitle=r?.typing?(t.group?live.label(r.typing)+' is typing…':'Typing…'):t.group?r?.members.length+' members':live.who(t.title)?.name
   return <><Avatar name={t.title} group={t.group} size={full?42:32}/><div className="thread-title">
     <button className="live-name" disabled={t.group} onClick={()=>live.visit(t.title)}><b>{t.title}</b></button>
     <span aria-live="polite">{subtitle}</span></div></>
 }
 const status=t.group?`${g.squad.members.length+1} members • ${1+g.squad.members.filter(m=>m.idleDays<=5).length} active`:full&&n?`Currently on ${n.kind} ${f!.spot+1}: ${n.title}`:presence(g,t.id)
 return <><Avatar name={t.id} group={t.group} size={full?42:32}/><div className="thread-title"><button style={{maxWidth:'100%',width:'auto',height:'auto',padding:0,justifyContent:'flex-start'}} onClick={()=>t.group?show('group'):t.id!=='Notes'&&show('player',t.id)}><b>{t.title}</b></button><span aria-live="polite">{typing?'Typing…':status}</span></div></>
}
export function TeamChatPanel({collapsed,collapse,show}:{collapsed:boolean;collapse:(val:boolean)=>void;show:(id:string)=>void}){
 const mode=useGame(s=>s.game.squad.mode);const {thread,threads}=useSocial(),[full,expand]=useState(false),[switcher,quick]=useState(false)
 const [drafts,setDrafts]=useState<Record<string,{text:string;quote?:string;quoteId?:string}>>({})
 const live=useLive()
 const select=live?.open??openThread
 const conversation=<Conversation key={thread.id} full={full} draft={drafts[thread.id]??{text:''}} change={d=>setDrafts(all=>({...all,[thread.id]:d}))} show={id=>{expand(false);show(id)}}/>
 return <div className="chat-rail"><section className="sheet dock" data-collapsed={collapsed}><div className="chat-head"><ChatIdentity thread={thread}/><button title="Quick thread switcher" aria-expanded={switcher} onClick={()=>quick(!switcher)}><ChevronsUpDown/></button><button title={collapsed?'Restore chat':'Collapse chat'} onClick={()=>collapse(!collapsed)}>{collapsed?<Plus/>:<Minus/>}</button><button title="Open Fullscreen Chat" onClick={()=>{expand(true);quick(false);collapse(false)}}><Maximize2/></button></div>
 {switcher&&<div className="chat-menu quick">{threads.map(t=><button key={t.id} onClick={()=>{select(t.id);quick(false);collapse(false)}}>{t.title}</button>)}</div>}
 {!collapsed&&<><div className="thread-strip">{threads.map(t=><button aria-pressed={t.id===thread.id} key={t.id} onClick={()=>select(t.id)}><Avatar name={live?t.title:t.id} group={t.group} size={25}/>{t.id==='Squad'?mode:t.title}{!!t.unread&&<span className="unread">{t.unread}</span>}</button>)}</div>{!full&&conversation}</>}</section>
 <AnimatePresence>{full&&<FullscreenWhatsAppChat close={()=>expand(false)}>{conversation}</FullscreenWhatsAppChat>}</AnimatePresence></div>
}
