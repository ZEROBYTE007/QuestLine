import { RaceSidebar } from '../../online/RaceView'
import { ProofImage } from '../ProofImage'
import {openPlayer} from '../../Lobby'
import {Side} from '../../V5'
import {useGame} from '../../store/useGameStore'
import {CatAvatar} from '../cat/CatAvatar'
import {ArrowUpRight,Heart,Plus,Users,ScrollText} from 'lucide-react'
import {useSocial,updateSocial} from '../social/useSocial'
export function Feed(){
 const {posts,interactions}=useSocial()
 return <div className="feed">{!posts.some(post=>post.kind==='Proof')&&<div className="empty-action">Complete a boss to share your first proof.<button className="outline-btn" onClick={()=>useGame.getState().set({page:'Social'})}>View feed</button></div>}{posts.filter(p=>p.kind==='Proof').map(p=>{
 const r=interactions[p.id]??{}
 return <div className="proof" key={p.id}><div className="row"><button onClick={()=>openPlayer(p.author)}><b>{p.author}</b></button>
 <button title="Respect" aria-label={'Respect '+p.author} aria-pressed={!!r.liked} onClick={()=>updateSocial({interactions:{...interactions,[p.id]:{...r,liked:!r.liked}}})}><Heart fill={r.liked?'currentColor':'none'}/> {p.count+Number(!!r.liked)}</button></div>
 <p>{p.title||p.road}</p>{p.image&&<ProofImage src={p.image} alt="Submitted proof"/>}{/^https?:[/][/]/i.test(p.text)?<a href={p.text} rel="noreferrer" target="_blank">View project <ArrowUpRight/></a>:<p className="secondary">{p.text}</p>}</div>
 })}</div>
}
function PersonalPanel() {
  const {set} = useGame()
  const {posts} = useSocial()
  const proofs = posts.filter(p => p.kind === 'Proof' && p.author === 'You')
  return <aside className="box squad comparison">
    <RaceSidebar/>
    <div className="divider"/>
    <div className="row"><h2><ScrollText/>My proofs</h2>
      <button aria-label="My notes and proofs" onClick={() => set({page:'Profile',profileTab:'Notes',selected:''})}><ArrowUpRight/></button></div>
    <div className="feed">
      {!proofs.length && <div className="empty-action">Your first completed boss proof will appear here.</div>}
      {proofs.map(p => <div className="proof" key={p.id}><b>{p.title || p.road}</b>
        {p.image && <ProofImage src={p.image} alt="Submitted proof"/>}<p>{p.text}</p></div>)}
    </div>
  </aside>
}
export function SquadPanel(){return useGame(s=>s.game.demo) ? <Side><Feed/></Side> : <PersonalPanel/>}
