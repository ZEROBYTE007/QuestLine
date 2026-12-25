import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bookmark, Heart, Medal, MessageCircle, Send, Trash2, Users, Route, GitFork, Flag, MessagesSquare } from 'lucide-react'
import { useGame, active } from '../../store/useGameStore'
import { level, rank } from '../../store/season'
import type { Roadmap } from '../../types/game'
import { relative, type Post } from '../../data/social'
import { createId } from '../../lib/id'
import { topics } from '../../online/race'
import { useHomeRace } from '../../online/Home'
import { Choice } from '../../productivity/Choice'
import { Avatar } from './FriendsActivityPanel'
import { PostComposer } from './PostComposer'
import { TeamChatPanel } from './TeamChatPanel'
import { ShareToChat } from './ShareToChat'
import { useLive, useLiveModel, LiveContext, manage } from './live'

type Outline={name:string;tasks:string[]}[]
function parseOutline(value:unknown):Outline{
  if(!Array.isArray(value)||!value.length||value.length>60)return []
  let count=value.length
  for(const row of value){
    if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>120||!Array.isArray(row.tasks)
      ||!row.tasks.every((s:unknown)=>typeof s==='string'&&s.trim()&&s.length<=120))return []
    count+=row.tasks.length
  }
  return count<=300?value:[]
}

// Fork only the reviewed outline. No source URLs, file data, progress, metadata or identifiers.
function fork(title:string,outline:Outline){
  const s=useGame.getState()
  const nodes:Roadmap['nodes']=[],edges:Roadmap['edges']=[]
  let last=''
  outline.forEach((row,i)=>{
    const id=createId(),x=100+i*320
    nodes.push({id,title:row.name,kind:'Phase',position:{x,y:90},steps:[],checked:[],prompt:'',xp:0,due:0,done:false})
    if(last)edges.push({id:createId(),source:last,target:id})
    last=id
    row.tasks.forEach((name,j)=>{
      const key=createId()
      nodes.push({id:key,title:name,kind:'Quest',position:{x,y:300+j*165},steps:[],checked:[],prompt:'',xp:40,due:0,done:false})
      edges.push({id:createId(),source:id,target:key})
    })
  })
  s.addJourney({id:createId(),title:title.slice(0,120),nodes,edges,category:'Academics',current:nodes[0].id,
    level:'Beginner',hours:5,days:90},{mode:'Solo',code:'',muted:false,shared:false,name:'',members:[]})
  s.set({page:'Map',selected:''})
}

function Photo({id}:{id:string}){
  const live=useLive()!
  const ref=useRef<HTMLDivElement>(null)
  const [src,set]=useState<string|null>(),[attempt,retry]=useState(0)
  useEffect(()=>{
    let mounted=true
    const view=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return
      view.disconnect()
      live.photo(id).then(data=>{if(mounted)set(data)}).catch(()=>{if(mounted)set(null)})
    },{rootMargin:'100px'})
    view.observe(ref.current!)
    return ()=>{mounted=false;view.disconnect()}
  },[id,attempt])
  return <div ref={ref} className="live-photo">
    {src?<img className="proof-image" alt="Shared proof" src={src}/>:src===null?<button onClick={()=>{set(undefined);retry(n=>n+1)}}>Retry photo</button>:'Loading photo…'}
  </div>
}

function PostCard({p,share,highlight}:{p:Post;share:()=>void;highlight:boolean}){
  const live=useLive()!
  const {home,raw,mine,mark,write,visit}=live
  const post=raw.posts.find(item=>item.id===p.id)!
  const summary=p.author==='You'?home.summary:home.board?.cards[post.author]?.summary
  const dialog=useRef<HTMLDialogElement>(null)
  const [expanded,expand]=useState(false),[comment,reply]=useState(''),[pending,wait]=useState(false)
  const comments=raw.comments.filter(c=>c.post===p.id)
  const liked=mine(p.id,'like'),saved=mine(p.id,'save')
  const outline=parseOutline(post.outline)
  return <section className={'sheet feed-post'+(highlight?' spotlight':'')} id={'post-'+p.id}>
    <div className="post-author">
      <button aria-label={'View '+p.author} onClick={()=>visit(p.author)}><Avatar name={p.author} size={43}/></button>
      <div><button onClick={()=>visit(p.author)}><b>{p.author==='You'?home.account?.profile.display_name:p.author}</b></button>
        {summary&&<code>Lv. {level(summary.life)} · {rank(summary.xp)}</code>}
        <p title={new Date(p.time).toLocaleString()}>Friends · {relative(p.time)}</p>
      </div>
      <span className="post-tools"><small>{p.kind}</small>
        {p.author==='You'&&<button className="delete-post" aria-label="Delete post" onClick={()=>dialog.current?.showModal()}><Trash2 size={16}/></button>}
      </span>
    </div>
    {p.text&&(/^https?:\/\/\S+$/i.test(p.text)?<a href={p.text} target="_blank" rel="noreferrer" className="underline">{p.text}</a>:<p className="copy">{p.text}</p>)}
    {post.image&&<Photo id={p.id}/>}
    {p.kind==='Achievement'&&<div className="certificate"><Medal/><div><small>Achievement</small><h3>{p.title||'Milestone shared'}</h3></div></div>}
    {p.kind==='Suggestion'&&<div className="tip-card"><div className="row"><Route/><b>{p.title||'Roadmap suggestion'}</b>
      <button className="outline-btn" aria-pressed={saved} onClick={()=>mark(p.id,'save',!saved)}><Bookmark/>{saved?'Saved':'Save Tip'}</button></div></div>}
    {!!outline.length&&<div className="tip-card"><div className="row"><Route/><b>{p.title}</b>
      <button className="outline-btn" onClick={()=>fork(p.title||'Shared roadmap',outline)}><GitFork/>Fork Roadmap</button></div>
      <code>{outline.map(row=>row.name).join(' → ')}</code></div>}
    <div className="row post-actions">
      <button title="Like post" aria-pressed={liked} onClick={()=>mark(p.id,'like',!liked)}><Heart fill={liked?'currentColor':'none'}/>Respect {p.count}</button>
      <button aria-expanded={expanded} onClick={()=>expand(!expanded)}><MessageCircle/>Comment {comments.length||''}</button>
      <button aria-haspopup="dialog" onClick={share}><Send/>Share to Chat</button>
    </div>
    {expanded&&<div className="comments">
      {comments.map(c=><p key={c.id}><b>{live.label(c.author)}</b> {c.body}
        {c.author===home.code&&<button title="Delete comment" onClick={()=>write('delete',{id:c.id,kind:'comment'})}><Trash2 size={14}/></button>}</p>)}
      <form className="row" onSubmit={async e=>{
        e.preventDefault()
        if(!comment.trim()||pending)return
        wait(true)
        if(await write('comment',{post:p.id,id:crypto.randomUUID(),text:comment.trim()}))reply('')
        wait(false)
      }}>
        <input aria-label="Comment" placeholder="Write a comment…" disabled={pending} maxLength={500} value={comment} onChange={e=>reply(e.target.value)}/>
        <button className="black" disabled={!comment.trim()||pending}>Reply</button>
      </form>
    </div>}
    <dialog ref={dialog} className="post-confirm" aria-label="Delete post">
      <article><h2>Delete this post?</h2><p>This removes the post, comments, reactions and copies shared in chats. This can’t be undone.</p>
        <div className="row"><button className="outline-btn" onClick={()=>dialog.current?.close()}>Cancel</button>
          <button className="confirm-delete-post" onClick={()=>{dialog.current?.close();void write('delete',{id:p.id,kind:'post'})}}>Delete post</button></div>
      </article>
    </dialog>
  </section>
}

function Feed({focus}:{focus?:{id:string}}){
  const live=useLive()!
  const {posts,home}=live
  const {game,notify}=useGame()
  const [filter,select]=useState('All Updates'),[popular,sort]=useState(false)
  const [sharing,share]=useState('')
  const current=posts.find(p=>p.id===sharing)
  const [highlight,mark]=useState('')
  const exists=posts.some(p=>p.id===focus?.id)
  useEffect(()=>{
    if(!focus)return
    select('All Updates')
    if(!exists)return
    mark(focus.id)
    const frame=requestAnimationFrame(()=>document.getElementById('post-'+focus.id)?.scrollIntoView({block:'center'}))
    const timer=window.setTimeout(()=>mark(''),2400)
    return ()=>{cancelAnimationFrame(frame);clearTimeout(timer)}
  },[focus,exists])
  const visible=posts.filter(p=>filter==='All Updates'||(filter==='Friends Only'?p.author!=='You':
    filter==='Saved'?live.mine(p.id,'save'):filter==='Suggestions'?['Suggestion','New roadmap'].includes(p.kind):['Achievement','Proof'].includes(p.kind)))
  if(popular)visible.sort((a,b)=>b.count-a.count)
  const publish=async (p:Post)=>{
    let outline:Outline|undefined
    if(p.kind==='New roadmap'){
      outline=parseOutline(topics(active(game)).map(g=>({name:g.name,tasks:g.rows.map(t=>t.title)})))
      if(!outline.length||new TextEncoder().encode(JSON.stringify(outline)).length>10800){
        notify('This outline is too large. Use a shared roadmap invitation instead.')
        return false
      }
    }
    const ok=await live.write('post',{id:crypto.randomUUID(),kind:p.kind,text:p.text,title:p.title?.slice(0,140),image:p.image,outline})
    if(ok){select('All Updates');sort(false);home.viewSocial(v=>({...v,focus:''}))}
    return ok
  }
  return <div className="feed-column">
    <div className="row filters">{['All Updates','Achievements','Suggestions','Friends Only','Saved'].map((k,i)=>
      <button key={k} aria-label={k} aria-pressed={filter===k} onClick={()=>select(k)}><span>{k}</span><span>{['All','Wins','Tips','Friends','Saved'][i]}</span></button>)}</div>
    <PostComposer publish={publish}/>
    {live.failure&&<p role="alert" className="live-error">{live.failure}</p>}
    <label className="sort-feed">Sort by <Choice aria-label="Sort by" value={popular?'Popular':'Recent'} onChange={e=>sort(e.target.value==='Popular')}>
      <option>Recent</option><option>Popular</option></Choice></label>
    {!visible.length&&<section className="sheet live-empty">
      {!home.social?.data?'Loading updates…':filter==='All Updates'?<><MessagesSquare/><b>Your feed starts here</b>
        <p>Share a milestone or a tip. Only accepted friends see your posts.</p></>:
        <>No matching updates.<button className="outline-btn" onClick={()=>select('All Updates')}>All updates</button></>}
    </section>}
    {visible.map(p=><PostCard key={p.id} p={p} highlight={highlight===p.id} share={()=>share(p.id)}/>)}
    {current&&<ShareToChat post={current} close={()=>share('')}/>}
    {posts.length>=home.socialView.posts&&posts.length<80&&
      <button className="outline-btn" onClick={()=>home.viewSocial(v=>({...v,posts:v.posts+20}))}>Earlier posts</button>}
  </div>
}

function Activity({show}:{show:(id:string)=>void}){
  const live=useLive()!
  const {home,posts}=live
  const {game:g,set}=useGame()
  const map=active(g)
  const events=posts.filter(p=>p.author!=='You').map(p=>({
    id:p.id,time:p.time,author:p.author,text:p.kind==='Proof'?'shared proof':p.kind==='Suggestion'?'shared a tip':
      p.kind==='Achievement'?'shared a milestone':p.kind==='New roadmap'?'shared a roadmap':'posted an update',
    go:()=>show(p.id)
  }))
  for(const friend of home.friends){
    const card=home.board?.cards[friend.code]
    if(!card)continue
    const focus=card.summary.focus
    if(focus||card.summary.daily)events.push({
      id:friend.code,time:Date.parse(card.updated),author:'@'+friend.handle,
      text:focus?focus.title+' · '+focus.done+'/'+focus.total+' · '+focus.stage:card.summary.daily+' XP on their last active day',
      go:()=>home.visit(friend.code)
    })
  }
  return <div className="social-rail">
    <section className="sheet mini-profile">
      <button className="row" onClick={()=>live.visit('You')}><Avatar name="You" size={50}/>
        <span><b>{home.account?.profile.display_name}</b><code>@{home.account?.profile.handle}</code></span><ArrowUpRight size={16}/></button>
      {!map.vacant&&<button className="my-road" onClick={()=>set({page:'Map'})}>{map.title}</button>}
      <div className="row"><span>Level<b>{level(g.lifetimeXp)}</b></span><span>Season<b>{rank(g.xp)}</b></span>
        <span>Bosses<b>{g.maps.flatMap(m=>m.nodes).filter(n=>n.done&&(n.kind==='Boss'||n.challenge)).length}</b></span></div>
    </section>
    <section className="sheet activity">
      <h2 className="row">Friends’ activity <span>{home.friends.length}</span></h2>
      <div>
        {events.sort((a,b)=>b.time-a.time).map(e=><button key={e.id} onClick={e.go}><Avatar name={e.author} size={32}/>
          <span><b>{e.author}</b> {e.text}<code>{relative(e.time)}</code></span></button>)}
        {!events.length&&<div className="live-empty"><Flag size={20}/><p>Posts and shared progress will appear here.</p></div>}
      </div>
      <button onClick={manage}><Users size={16}/>Friends &amp; shared roadmaps</button>
    </section>
  </div>
}

export function OnlineSocial({home}:{home:NonNullable<ReturnType<typeof useHomeRace>>}){
  const live=useLiveModel(home)
  const [tab,choose]=useState('Feed'),[focus,mark]=useState<{id:string}>(),[collapsed,collapse]=useState(false)
  const dialog=useGame(s=>s.dialog)
  const open=useGame(s=>s.chatOpen)
  useEffect(()=>{
    if(!open)return
    choose('Chat');collapse(false);useGame.getState().set({chatOpen:0})
  },[open])
  function show(id:string){
    choose('Feed');mark({id})
    if(!live.posts.some(p=>p.id===id))home.viewSocial(v=>({...v,focus:id}))
  }
  return <LiveContext.Provider value={live}>
    <section className="social online-social">
      <div className="row live-title">
        <h1>Social</h1>
        <button className="outline-btn" onClick={manage}><Users size={16}/>{home.requests?'Requests · '+home.requests:'Friends · '+home.friends.length}</button>
      </div>
      {home.linkStatus&&!dialog&&<div className="sheet row live-invite" role="status"><b>{home.linkStatus}</b>
        {home.ticket&&home.linkStatus.includes('retry')&&<button onClick={home.retryLink}>Retry</button>}
        <button onClick={home.dismissLink}>Dismiss</button></div>}
      {home.error&&!dialog&&<p className="live-error" role="alert">{home.error} <button onClick={home.retry}>Retry</button></p>}
      <div className="social-switch filters">{['Feed','Activity','Chat'].map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>choose(t)}>{t}{t==='Chat'&&!!home.unread&&' · '+home.unread}</button>)}</div>
      <div className="social-grid" data-tab={tab}>
        <Activity show={show}/><Feed focus={focus}/>
        {live.thread?<TeamChatPanel collapsed={collapsed} collapse={collapse} show={show}/>:
          <div className="chat-rail"><section className="sheet live-empty"><MessagesSquare/>
            <b>{home.board?'Start a conversation':'Opening chats…'}</b>
            {home.board&&<><p>Chat with a friend once your request is accepted.</p>
            <button className="black" onClick={manage}>Add a friend</button></>}
          </section></div>}
      </div>
    </section>
  </LiveContext.Provider>
}
