import { ProofImage } from '../ProofImage'
import {athlete} from '../../race'
import {show} from '../../V5'
import {useRef,useState} from 'react'
import {Heart,MessageCircle,Send,Bookmark,GitFork,Medal,Route,Trash2} from 'lucide-react'
import {relative,type Post,type Reaction} from '../../data/social'
import {build,templates} from '../../data/mockData'
import {rank,useGame} from '../../store/useGameStore'
import {Avatar} from './FriendsActivityPanel'
import {deletePost,updateSocial,useSocial} from './useSocial'

function PostTools({post}: {post: Post}) {
 const dialog = useRef<HTMLDialogElement>(null)
 const close = () => dialog.current?.close()
 if (post.author !== 'You') return <small>{post.kind}</small>
 return <>
   <span className="post-tools">
     <small>{post.kind}</small>
     <button className="delete-post" type="button" aria-label="Delete post" title="Delete post"
       aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}><Trash2 size={17}/></button>
   </span>
   <dialog className="post-confirm" ref={dialog} aria-label="Delete post" onCancel={close}
     onClick={e=>{if(e.target===dialog.current)close()}}>
     <article>
       <h2>Delete this post?</h2>
       <p>This removes the post, its comments and any copies shared in chat. This can’t be undone.</p>
       {post.kind==='Proof' && post.id.startsWith('proof-') && <p>Your quest proof and XP will stay intact.</p>}
       <div className="row">
         <button className="outline-btn" onClick={close}>Cancel</button>
         <button className="confirm-delete-post" onClick={()=>{close();deletePost(post.id)}}>Delete post</button>
       </div>
     </article>
   </dialog>
 </>
}

export function FeedPostCard({post:p,highlight,share}:{post:Post;highlight:boolean;share:()=>void}){
 const {game:g,save,notify}=useGame(),{interactions}=useSocial(),r=interactions[p.id]??{},comments=r.comments??[]
 const [expanded,toggle]=useState(false),[reply,write]=useState('')
 const update=(change:Reaction)=>updateSocial({interactions:{...interactions,[p.id]:{...r,...change}}})
 const player=athlete(g,p.author)
 const level=player.level+' · '+rank(player.xp,player.me?g:undefined)
 const preview=templates.find(t=>t[0]===p.road)?.slice(1,4)??g.maps.find(m=>m.title===p.road)?.nodes.filter(n=>n.kind==='Phase').slice(0,3).map(n=>n.title)
 const fork=()=>{const i=g.maps.findIndex(m=>m.title===p.road);if(i<0)save({maps:[...g.maps,build(p.road)]});notify(i<0?'Roadmap added to your Map switcher':'Already in your Map switcher')}
 return <section id={'post-'+p.id} className={'sheet feed-post'+(highlight?' spotlight':'')}><div className="post-author"><button aria-label={'View '+p.author} onClick={()=>p.author==='You'?useGame.getState().set({page:'Profile'}):show('player',p.author)}><Avatar name={p.author} size={43}/></button><div><button style={{display:'inline-flex'}} onClick={()=>p.author==='You'?useGame.getState().set({page:'Profile'}):show('player',p.author)}><b>{p.author==='You'?g.profile.name:p.author}</b></button> <code>Lv. {level}</code><p>Racing on {p.road} · {relative(p.time)}</p></div>
   <PostTools post={p}/>
 </div>
 {p.text&&(/^https?:\/\/\S+$/i.test(p.text)?<a className="underline" target="_blank" rel="noreferrer" href={p.text}>{p.text}</a>:<p className="copy">{p.text}</p>)}{p.image&&<ProofImage className="proof-image" src={p.image} alt={'Proof by '+p.author}/>}
 {p.kind==='Suggestion'||p.kind==='New roadmap'?<div className="tip-card"><div className="row"><Route/><b>{p.title}</b>{p.kind==='Suggestion'?<button className="outline-btn" aria-pressed={!!r.saved} onClick={()=>update({saved:!r.saved})}><Bookmark/>{r.saved?'Saved':'Save Tip'}</button>:<button className="outline-btn" onClick={fork}><GitFork/>Fork Roadmap</button>}</div><code>{preview?.join(' → ')}</code></div>:p.title&&<div className="certificate"><Medal/><div><small>{p.kind==='Proof'?'Proof submitted':'Milestone cleared'}</small><h3>{p.title}</h3>{p.xp!=null&&<code>+{p.xp} XP</code>}</div></div>}
 <div className="row post-actions"><button aria-pressed={!!r.liked} onClick={()=>update({liked:!r.liked})}><Heart fill={r.liked?'currentColor':'none'}/>Respect {p.count+Number(!!r.liked)}</button><button aria-expanded={expanded} onClick={()=>toggle(!expanded)}><MessageCircle/>Comment {comments.length||''}</button><button aria-haspopup="dialog" onClick={share}><Send/>Share to Chat</button></div>
 {expanded&&<div className="comments">{comments.map((c,i)=><p key={i}>{c}</p>)}<form className="row" onSubmit={e=>{e.preventDefault();if(reply.trim()){update({comments:[...comments,'You: '+reply.trim()]});write('')}}}><input aria-label="Comment" placeholder="Write a comment…" maxLength={500} value={reply} onChange={e=>write(e.target.value)}/><button className="black" disabled={!reply.trim()}>Reply</button></form></div>}</section>
}
