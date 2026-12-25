import {useLive,useSeen} from './live'
import {MessageActions, reactions, reactionsFor} from './MessageActions'
import {Fragment,useEffect,useRef,useState} from 'react'
import {Search,Pin,Ellipsis,CheckCheck,Send,Plus,Smile,X,Route,Medal} from 'lucide-react'
import {MessageScrollerProvider,MessageScroller,MessageScrollerViewport,MessageScrollerContent,MessageScrollerButton} from '@/components/ui/message-scroller'
import {Message} from '@/components/ui/message'
import {Bubble,BubbleContent} from '@/components/ui/bubble'
import {Marker} from '@/components/ui/marker'
import {Attachment} from '@/components/ui/attachment'
import {openPlayer} from '../../Lobby'
import {Avatar} from './FriendsActivityPanel'
import {useSocial,send,updateThread} from './useSocial'
import {active,useGame} from '../../store/useGameStore'
import {clock,type MessageData} from '../../data/social'
function date(time:number){const d=new Date(time),today=new Date();if(d.toDateString()===today.toDateString())return 'Today';today.setDate(today.getDate()-1);return d.toDateString()===today.toDateString()?'Yesterday':d.toLocaleDateString()}
type Draft={text:string;quote?:string;quoteId?:string}
export function Conversation({full,draft,change,show}:{full:boolean;draft:Draft;change:(d:Draft)=>void;show:(id:string)=>void}){
 const {thread,posts}=useSocial(),{game}=useGame(),map=active(game),node=map.nodes.find(n=>n.id===map.current)??map.nodes[0]
 const [query,search]=useState(''),[searching,find]=useState(false),[pins,pin]=useState(false),[menu,popup]=useState(''),input=useRef<HTMLTextAreaElement>(null)
 const live=useLive()
 const [busy,wait]=useState(false)
 const seen=useSeen(thread.id,(!pins&&!searching)?thread.items.at(-1)?.id:undefined)
 const items=thread.items.filter(m=>(!pins||m.pinned)&&[m.text,m.card?.title,m.author].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
 const [actionId, selectAction] = useState('')
 const press = useRef<number | undefined>(undefined)
 function cancelPress() { window.clearTimeout(press.current) }
 useEffect(() => cancelPress, [])
 const selected = thread.items.find(m => m.id === actionId)
 const quote = draft.quoteId && thread.items.some(m=>m.id===draft.quoteId) ? draft.quote : undefined
 async function submit(text=draft.text,card?:MessageData['card']){
 if(busy||(!text.trim()&&!card))return
 if(live){
   wait(true)
   const ok=await live.write('send',{room:thread.id,id:crypto.randomUUID(),
     text:card?.postId?'':text.trim(),post:card?.postId,milestone:card?.type==='Roadmap'?card.title.slice(0,140):undefined,
     quote:quote?draft.quoteId:undefined})
   wait(false)
   if(!ok)return
 }else send(text.trim(),card,quote,quote ? draft.quoteId : undefined)
 change({text:''});popup('');pin(false);search('');find(false);input.current?.focus()}
 return <>{full&&<div className="chat-utilities"><button aria-pressed={searching} title="Search messages" onClick={()=>{find(!searching);search('')}}><Search/></button><button title="Pinned messages" aria-pressed={pins} onClick={()=>pin(!pins)}><Pin/></button></div>}
 {searching&&<input autoFocus placeholder="Search in conversation" aria-label="Search in conversation" type="search" value={query} onChange={e=>search(e.target.value)}/>}
 <MessageScrollerProvider autoScroll key={`${thread.id}-${pins}-${searching}-${thread.items.length}`}><MessageScroller className="transcript"><MessageScrollerViewport><MessageScrollerContent role="log" aria-label="Messages" className="messages">
 {live&&thread.items.length>=live.home.socialView.messages&&live.home.socialView.messages<250&&<button className="outline-btn" onClick={()=>live.home.viewSocial(v=>({...v,messages:v.messages+50}))}>Earlier messages</button>}
 {!items.length&&<p>{pins?'No pinned messages':query?'No matching messages':'Start the conversation'}</p>}
 {items.map((m,i)=>{const mine=m.author==='You',last=items[i-1],divider=!last||date(last.time)!==date(m.time),first=divider||last.author!==m.author,postId=m.card?.postId
 return <Fragment key={m.id}>{divider&&<Marker className="date-divider"><small>{date(m.time)}</small></Marker>}
 <Message align={mine?'end':'start'} className={first?'burst':''}>{!mine&&(first?<button aria-label={'View '+m.author} onClick={()=>live?live.visit(m.author):openPlayer(m.author)}><Avatar name={m.author} size={29}/></button>:<span style={{width:29}}/>)}
 <Bubble align={mine?'end':'start'}><BubbleContent className="chat-text" tabIndex={0}
 onPointerDown={e=>{if(e.pointerType==='touch'){cancelPress();press.current=window.setTimeout(()=>selectAction(m.id),480)}}}
 onPointerUp={cancelPress} onPointerCancel={cancelPress} onPointerMove={cancelPress}
 onContextMenu={e=>{e.preventDefault();selectAction(m.id)}}
 onKeyDown={e=>{if(e.key==='Enter'&&e.target===e.currentTarget)selectAction(m.id)}}>{!mine&&first&&thread.group&&<b>{m.author}</b>}{m.quote&&<blockquote>{m.quote}</blockquote>}{m.text}
 {m.card&&<Attachment className="shared-card"><button disabled={!postId} onClick={()=>postId&&show(postId)}>{m.card.type==='Roadmap'?<Route/>:<Medal/>}<span><small>{m.card.type}{m.pinned?' • Pinned':''}</small>{m.card.title}</span></button></Attachment>}
 {!m.deleted && <button className="fast-react" aria-label="React to message" onClick={()=>selectAction(m.id)}><Smile /></button>}
 <time>
 {m.pinned&&<Pin aria-label="Pinned"/>}
 {m.edited&&'Edited '}
 {Object.values(reactionsFor(m)).length>0&&<button className="vote-count" onClick={()=>selectAction(m.id)}>
 {[...new Set(Object.values(reactionsFor(m)))].join('')} {Object.keys(reactionsFor(m)).length}</button>}
 {clock(m.time)}{mine&&full&&game.profile.readReceipts&&(!live||live.room?.read&&Date.parse(live.room.read)>=m.time)&&<CheckCheck aria-label="Read"/>}
 <button aria-label="Message actions" className="bubble-more" onClick={()=>selectAction(m.id)}><Ellipsis/></button>
 </time>
 </BubbleContent></Bubble></Message></Fragment>})}</MessageScrollerContent></MessageScrollerViewport><MessageScrollerButton/></MessageScroller></MessageScrollerProvider>
 {selected && <MessageActions message={selected} threadId={thread.id} close={()=>selectAction('')} reply={()=>{
   change({...draft,quote:selected.author+': '+(selected.text||selected.card?.title),quoteId:selected.id})
   selectAction('')
   input.current?.focus()
 }}/>}
 <div ref={seen} className="chat-input">
 {live?.failure&&<small role="alert">{live.failure}</small>}{quote&&<div className="row quoted"><span>{quote}</span><button title="Cancel reply" onClick={()=>change({text:draft.text})}><X/></button></div>}
 {menu&&<div className={'chat-menu '+menu}>{menu==='emoji'?reactions.map(r=><button key={r} onClick={()=>{change({...draft,text:draft.text+r});popup('');input.current?.focus()}}>{r}</button>):<>{node&&!map.vacant&&<button onClick={()=>submit(map.title,{type:'Roadmap',title:node.title})}><Route/>Share current milestone</button>}{posts.filter(p=>p.kind==='Proof'||p.kind==='Achievement').map(p=><button key={p.id} onClick={()=>submit(p.author+': '+p.text,{type:'Proof',title:p.title||p.road,postId:p.id})}><Medal/>{p.author} · {p.title||'Photo proof'}</button>)}<button onClick={()=>submit('A little nudge — ready for the next quest?')}>Send a nudge</button></>}</div>}
 <div className="row"><button title="Share a milestone or proof" aria-expanded={menu==='share'} onClick={()=>popup(menu==='share'?'':'share')}><Plus/></button>{full&&<button title="Emoji picker" onClick={()=>popup(menu==='emoji'?'':'emoji')}><Smile/></button>}
 <textarea ref={input} rows={1} maxLength={2000} aria-label="Message" placeholder="Write a message…" value={draft.text} readOnly={busy} onChange={e=>{change({...draft,text:e.target.value});if(e.target.value)live?.typing()}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();submit()}}}/><button title="Send" className="send-button" disabled={busy||!draft.text.trim()} onClick={()=>submit()}><Send/></button></div></div></>
}
