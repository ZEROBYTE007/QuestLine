import {Choice} from '../../productivity/Choice'
import { useState } from 'react'
import { MessageCircle, Search, UserPlus, Users } from 'lucide-react'
import { rivals } from '../../data/mockData'
import { directory } from '../../world'
import { msg, show } from '../../V5'
import { requestReply } from '../../race'
import { useGame } from '../../store/useGameStore'
import { matchesPlayer, playerId, presence } from '../../store/profile'
import { resolveMessage, simulateIncoming } from '../../store/inbox'
import { Avatar } from '../social/FriendsActivityPanel'

export const players = [...new Set(['Alex','Chloe','Sam', ...rivals.map(r => r.name)])]

function simulateChat(sender: string) {
  const { game, set, notify } = useGame.getState()
  if (!game.friends.includes(sender) || game.profile.messages === 'Nobody' || game.blocked.includes(sender))
    return notify('Choose a friend who can message you')
  msg(sender)
  set({ typingFrom: sender })
  window.setTimeout(() => {
    const current = useGame.getState()
    if (current.typingFrom !== sender) return
    current.set({ typingFrom: undefined })
    simulateIncoming(sender,'message')
  }, 2400)
}

function Player({ name }: { name: string }) {
  const g = useGame(s => s.game)
  const status = presence(g, name)
  return <button className="friend-link" onClick={() => show('player',name)}>
    <Avatar name={name} size={48} />
    <span><b>{name}</b><code>@{name.toLowerCase()} · {playerId(name)}</code></span>
    <span className="online-state" data-state={status}>{status}{status === 'Offline' && <code>{g.squad.members.find(m=>m.name===name)?.idleDays ?? 22}d ago</code>}</span>
  </button>
}

export function Friends() {
  const { game: g, save } = useGame()
  const [filter, choose] = useState('My friends')
  const [query, search] = useState('')
  const [limit, more] = useState(15)
  const people = [...new Set([...g.friends, ...g.sent, ...g.requests, ...g.squad.members.map(m => m.name), ...players])]
  const list = filter === 'Blocked' ? g.blocked : filter === 'My friends' ? g.friends : people.filter(n => !g.blocked.includes(n))
  const results = list.filter(n => matchesPlayer(n, query))
  return <section className="profile-panel directory">
    <div className="profile-filters">{['My friends','Find players','Blocked'].map(f =>
      <button key={f} aria-pressed={filter === f} onClick={() => { choose(f); search(''); more(15) }}>{f}</button>)}</div>
    <label className="player-search"><Search /><input type="search" placeholder="Search by username or 10-character ID" aria-label="Search players" value={query} onChange={e => search(e.target.value)} /></label>
    <p className="local-note">Demo players only. Messages and invites stay on this device.</p>
    <button className="outline-btn" onClick={()=>location.assign(import.meta.env?.VITE_QL_AWS_URL ? '/?online=1' : 'https://preview-odom--questline.amplify.app/?online=1')}>
      <UserPlus/> Add real friends
    </button>
    {filter === 'My friends' && !g.friends.length ? <div className="empty-action">Find a player by username or player ID.
      <button className="outline-btn" onClick={() => { choose('Find players'); search('') }}><UserPlus/>Add friend</button>
    </div> : !results.length && <p>{filter === 'My friends' && query ? 'No matching friends. Try Find players.' : 'No players here.'}</p>}
    {results.slice(0,limit).map(name => {
      const sent = g.sent.includes(name)
      return <div className="friend-row" key={name}>
        <Player name={name} />
        {g.blocked.includes(name) ? <button className="outline-btn" onClick={() => save({blocked:g.blocked.filter(v => v !== name)})}>Unblock</button> :
          g.friends.includes(name) ? <button className="outline-btn" onClick={() => msg(name)}><MessageCircle /> Message</button> :
          g.requests.includes(name) ? <button className="black" onClick={() => save(requestReply(g,name,true))}>Accept</button> :
          <button className={sent ? 'outline-btn' : 'black'} onClick={() => save({sent:sent ? g.sent.filter(n => n !== name) : [...g.sent,name]})}>
            {!sent && <UserPlus />}{sent ? 'Cancel request' : 'Add friend'}
          </button>}
      </div>
    })}
    {results.length > limit && <button className="outline-btn" onClick={() => more(limit+15)}>Show more</button>}
  </section>
}

export function Inbox() {
  const { game: g, save } = useGame()
  const [sender, select] = useState('Rin20')
  const group = (code: string) => directory.find(t => t.code === code)?.name ?? code
  return <section className="profile-panel directory">
    <h2>Friend requests</h2>
    {!g.requests.length && <p>No new friend requests</p>}
    {g.requests.map(name => <div key={name} className="friend-row">
      <Player name={name} />
      <button className="black" onClick={() => save(requestReply(g,name,true))}>Accept</button>
      <button onClick={() => save(requestReply(g,name,false))}>Decline</button>
    </div>)}
    <h2>Group invitations</h2>
    {!g.invites.length && <p>No pending invitations</p>}
    {g.invites.map(code => <div key={code} className="friend-row">
      <Users /><b>{group(code)}</b>
      <button className="outline-btn" onClick={() => show('join',code)}>View invite</button>
      <button onClick={() => save({invites:g.invites.filter(v => v !== code)})}>Decline</button>
    </div>)}
    <h2>Message requests</h2>
    {!g.profile.messageRequests.length && <p>No new message requests</p>}
    {g.profile.messageRequests.map(m => <div className="friend-row" key={m.id}>
      <div><b>{m.author}</b><p>{m.text}</p></div>
      <button className="black" onClick={() => { resolveMessage(m,true); msg(m.author) }}>Accept</button>
      <button onClick={() => resolveMessage(m,false)}>Decline</button>
    </div>)}
    {!!g.sent.length && <h2>Sent requests</h2>}
    {g.sent.map(name => <div key={name} className="friend-row">
      <Player name={name} />
      <button className="outline-btn" onClick={() => save({sent:g.sent.filter(v => v !== name)})}>Cancel request</button>
    </div>)}
    {g.demo && <details><summary>Local demo controls</summary>
      <div className="demo-inbox">
        <Choice aria-label="Simulate sender" value={sender} onChange={e => select(e.target.value)}>{players.map(n => <option key={n}>{n}</option>)}</Choice>
        <button className="outline-btn" onClick={() => simulateIncoming(sender,'friend')}>Simulate friend request</button>
        <button className="outline-btn" onClick={() => simulateIncoming(sender,'message')}>Simulate message</button>
        {g.friends.includes(sender) && <button className="outline-btn" onClick={() => simulateChat(sender)}>Preview typing in chat</button>}
        {g.sent.map(name => <button key={name} onClick={() => save({friends:[...new Set([...g.friends,name])],sent:g.sent.filter(v => v !== name)})}>Simulate {name} accepting</button>)}
        {g.applied.map(code => <button key={code} onClick={() => save({invites:[...new Set([...g.invites,code])],applied:g.applied.filter(v => v !== code)})}>Simulate approval · {group(code)}</button>)}
      </div>
    </details>}
  </section>
}
