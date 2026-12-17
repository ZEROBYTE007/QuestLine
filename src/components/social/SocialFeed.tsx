import {Choice} from '../../productivity/Choice'
import {useState,useEffect} from 'react'
import {PostComposer} from './PostComposer'
import {FeedPostCard} from './FeedPostCard'
import {ShareToChat} from './ShareToChat'
import {updateSocial,useSocial} from './useSocial'
import {useGame} from '../../store/useGameStore'
export function SocialFeed({focus}:{focus?:{id:string}}){
 const [sharingId,setSharingId]=useState('')
 const [filter,select]=useState('All Updates'),[popular,sort]=useState(false),[highlight,mark]=useState('')
 const {posts,interactions}=useSocial(),{game}=useGame()
 const sharing=posts.find(post=>post.id===sharingId)
 useEffect(()=>{if(!focus)return;select('All Updates');mark(focus.id);const frame=requestAnimationFrame(()=>document.getElementById('post-'+focus.id)?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));const timer=setTimeout(()=>mark(''),2400);return()=>{cancelAnimationFrame(frame);clearTimeout(timer)}},[focus])
 const count=(p:typeof posts[number])=>p.count+Number(!!interactions[p.id]?.liked)
 const list=posts.filter(p=>filter==='All Updates'||(filter==='Friends Only'?game.friends.includes(p.author):filter==='Squad Only'?p.squad:filter==='Suggestions'?['Suggestion','New roadmap'].includes(p.kind):['Achievement','Proof'].includes(p.kind))).sort((a,b)=>(popular?count(b)-count(a):0)||b.time-a.time)
 return <div className="feed-column"><div className="row filters">{['All Updates','Achievements','Suggestions',game.squad.mode==='Solo'?'Friends Only':'Squad Only'].map(k=><button key={k} aria-pressed={filter===k} onClick={()=>select(k)}>{k}</button>)}</div><PostComposer publish={p=>{updateSocial({posts:[{...p,mapId:game.maps[game.active].id,groupCode:game.squad.code},...game.social!.posts]});select('All Updates');sort(false)}}/>
 <label className="sort-feed">Sort by: <Choice aria-label="Sort by" value={popular?'Popular':'Recent'} onChange={e=>sort(e.target.value==='Popular')}><option>Recent</option><option>Popular</option></Choice></label>
 {!list.length&&<div className="sheet feed-post"><div className="empty-action">
    {filter==='All Updates'?<>Complete a boss to post your first proof.<button className="outline-btn" onClick={()=>useGame.getState().set({page:'Map'})}>Open map</button></>:<>No updates match this filter.<button className="outline-btn" onClick={()=>select('All Updates')}>All updates</button></>}
   </div></div>}
 {list.map(p=><FeedPostCard key={p.id} post={p} highlight={highlight===p.id} share={()=>setSharingId(p.id)}/>)}
 {sharing && <ShareToChat post={sharing} close={()=>setSharingId('')} />}
 </div>
}
