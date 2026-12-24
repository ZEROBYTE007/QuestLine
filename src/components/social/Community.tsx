import { useState } from 'react'
import { createId } from '../../lib/id'
import { Connect } from '../../online/Connect'
import { useGame } from '../../store/useGameStore'
import { ProofImage } from '../ProofImage'
import { updateSocial, useSocial } from './useSocial'

// Keep the player's own work accessible without rendering simulated conversations.
function Notebook() {
  const {threads, posts} = useSocial()
  const [text, edit] = useState('')
  const entries = [...posts, ...threads.filter(t => t.id === 'Notes').flatMap(t => t.items)].filter(item => item.author === 'You')
    .sort((a,b) => b.time - a.time)
  return <div className="ql-local">
    <h2>Personal notes</h2>
    <p>Notes and proofs saved on this device are private.</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (!text.trim()) return
      const social = useGame.getState().game.social!
      const message = {id:createId(), author:'You', text:text.trim(), time:Date.now()}
      updateSocial({threads:social.threads.some(t => t.id === 'Notes') ?
        social.threads.map(t => t.id === 'Notes' ? {...t,items:[...t.items,message]} : t) :
        [...social.threads,{id:'Notes', title:'Personal notes', group:false, unread:0, items:[message]}]})
      edit('')
    }}>
      <label>New note<input placeholder="Write a note…" required value={text} onChange={e => edit(e.target.value)} maxLength={2000}/></label>
      <button className="ql-primary" disabled={!text.trim()}>Save note</button>
    </form>
    {entries.map(item => <div className="ql-group" key={item.id}>
      {'title' in item && item.title && <b>{item.title}</b>}
      {'image' in item && item.image && <ProofImage src={item.image} alt="Saved proof"/>}
      <div>{item.text}</div>
      <p>{new Date(item.time).toLocaleDateString()}</p>
    </div>)}
  </div>
}

export function Community({arena=false}: {arena?: boolean}) {
  const g = useGame(s => s.game)
  return <section className="view ql-community">
    <h1>{arena ? 'Arena' : 'Social'}</h1>
    {arena && <div className="ql-local">
      <h2>{g.profile.name} · On this device</h2>
      <div className="ql-bar"><b>{g.lifetimeXp} lifetime XP</b><b>{g.daily} XP today</b><b>{g.streak} day streak</b></div>
      <p>The leaderboard uses online XP shared by your friends.</p>
    </div>}
    <Connect profile={g.profile} arena={arena}/>
    {!arena && <Notebook/>}
  </section>
}
