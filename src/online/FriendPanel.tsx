import { useEffect, useRef, useState } from 'react'
import { Link2, RefreshCw, UserPlus, Users } from 'lucide-react'
import type { CloudAdapter, CloudSession, FriendSnapshot } from '../backend/cloud'

export function invitation() {
  const fromUrl=new URLSearchParams(location.search).get('friend')
  if(fromUrl && /^Q[0-9a-f]{9}$/i.test(fromUrl))return fromUrl.toUpperCase()
  return /^#friend=(Q[0-9a-f]{9})$/i.exec(location.hash)?.[1].toUpperCase() ?? ''
}

const problems: Record<string, string> = {
  SELF_REQUEST: 'That’s your own username. Copy your invite link to share it with a friend.',
  UNAVAILABLE: 'Can’t reach that player. Check their @username and ask them to finish signup and allow friend requests.',
  CONNECTED: 'Already connected or waiting for a reply. Refresh to see your requests.',
  REQUEST_LIMIT: 'You have 30 outgoing requests. Cancel one before sending another.',
  INVALID_ACTION: 'This invitation has changed. Refresh to see the latest status.',
  RATE_LIMITED: 'Please wait a minute before trying again.',
  SIGN_IN_REQUIRED: 'Sign in again to see your friends.',
  FORBIDDEN: 'Check your beta access before continuing.',
}

type Props = {
  api: CloudAdapter
  account: CloudSession
  refresh: () => Promise<boolean>
  busy: boolean
  viewFriend?:(code:string)=>void
  changed?:()=>Promise<void>
  snapshot?:FriendSnapshot
  compact?:boolean
  openMap?:(id:string)=>Promise<boolean>
  arena?: boolean
}

export function FriendPanel({api, account, refresh, busy, arena, changed, snapshot, compact, openMap, viewFriend}: Props) {
  const {profile, maps, player} = account
  const [local, setData] = useState<FriendSnapshot>()
  const data = changed ? snapshot : local
  const [working, setWorking] = useState(false)
  const [error, warn] = useState('')
  const [message, announce] = useState('')
  const [target, setTarget] = useState(invitation)
  const [sentTo,setSentTo]=useState('')
  const [filter, setFilter] = useState('')
  const [fallback, setFallback] = useState('')
  const generation = useRef(0)
  const disabled = working || busy

  async function update(action?: string, code = '', map: string | null = null) {
    const id = ++generation.current
    setWorking(true)
    warn('')
    announce('')
    let saved = false
    try {
      if (action) {
        await api.friendAction(action, code, map)
        saved = true
        await changed?.()
        if (action === 'request') {
          setSentTo(code)
          setTarget('')
          if (invitation()) {
            const url=new URL(location.href)
            url.searchParams.delete('friend')
            if(url.hash.startsWith('#friend=')) url.hash=''
            history.replaceState(null,'',url)
          }
        }
        if(action==='join' && map && openMap){
          await refresh()
          await openMap(map)
          return
        }
        // Account refresh also reloads this panel, including its map list.
        if (['join','leave','remove','block'].includes(action) && await refresh()) return
      }
      if (changed && !action) await changed()
      const next = changed ? undefined : await api.friends()
      if (generation.current !== id) return
      setData(next)
      if (action) announce(({request:'Request sent', accept:'Friend added', invite:'Roadmap invitation sent',
        join:'Joined roadmap', block:'Player blocked'} as Record<string,string>)[action] ?? 'Updated')
    } catch (err) {
      if (generation.current !== id) return
      const key = err instanceof Error ? err.message : ''
      if (saved || key === 'SIGN_IN_REQUIRED' || key === 'FORBIDDEN') setData(undefined)
      warn(saved ? 'Saved. Refresh to reload your friends.' :
        problems[key] ?? (action ? 'Couldn’t confirm the change. Refresh to check your friends.' : 'Couldn’t load your friends. Check your connection and refresh.'))
    } finally {
      if (generation.current === id) setWorking(false)
    }
  }
  useEffect(() => {
    if(!changed) void update()
    return () => { generation.current++ }
  }, [api, changed ? undefined : account])

  async function copy() {
    const token=crypto.randomUUID()
    const link = new URL('/?online=1#invite=' + token, location.href).href
    warn('')
    announce('')
    setFallback('')
    setWorking(true)
    try {
      await api.friendLink(token,true)
      try {
        await navigator.clipboard.writeText(link)
        announce('Invite link copied')
      } catch { setFallback(link) }
    } catch(err) {
      warn(err instanceof Error && err.message==='LINK_LIMIT' ?
        'You have 30 unused links. Send a request by username instead.' : 'Couldn’t create a link. Check your connection and try again.')
    } finally { setWorking(false) }
  }

  const value=target.trim()
  const username=value.replace(/^@/,'').toLowerCase()
  const legacy=!!invitation() && value===invitation()
  const match=data?.people.find(p=>legacy ? p.code===value : p.handle===username)
  const own=legacy ? value===profile.player_code : username===profile.handle
  const invalid=!!value&&!/^[a-z0-9_]{3,24}$/.test(username)
  const hint=own?'That’s your username. Share your invite link instead.':
    invalid?'Enter a username with 3–24 letters, numbers or underscores.':
    match?.state==='friends'?'Already friends.':match?.state==='sent'?'Request already sent.':
    match?.state==='blocked'?'Unblock this player in Privacy first.':''
  const accept=match?.state==='received'
  const send=()=>{
    if(disabled || !value || hint)return
    if(accept){setTarget(''); void update('accept',match.code)}
    else void update('request',legacy ? value : '@'+username)
  }
  const people = data?.people ?? []
  const sentPerson=people.find(p=>p.code===sentTo || '@'+p.handle===sentTo)
  const status=message==='Request sent' && sentPerson?.state==='friends'
    ? '@'+sentPerson.handle+' accepted your request' : message
  const friends = people.filter(p => p.state === 'friends')
  const query = filter.trim().replace(/^@/, '').toLowerCase()
  const matches = friends.filter(p => p.handle.includes(query) || p.name.toLowerCase().includes(query))
  const received = people.filter(p => p.state === 'received')
  const sent = people.filter(p => p.state === 'sent')
  const blocked = people.filter(p => p.state === 'blocked')
  const owned = maps.filter(m => m.role === 'owner')
  const ranking = friends.filter(p => p.xp != null).map(p => ({name:'@' + p.handle, xp:p.xp!}))
  if (player) ranking.push({name:'You', xp:player.lifetimeXp})
  ranking.sort((a,b) => b.xp - a.xp)
  function button(label: string, action: string, code: string, map: string | null = null, confirmText = '') {
    return <button type="button" disabled={disabled} onClick={() => {
      if (!confirmText || window.confirm(confirmText)) void update(action, code, map)
    }}>{label}</button>
  }
  return <div className="ql-friends" aria-label="Friends and invitations" role="region">
    {received.length > 0 && <section className="ql-incoming" aria-label="Incoming friend requests">
      <h3>Friend requests · {received.length}</h3>
      {received.map(p => <div className="ql-bar" key={p.code}>
        <div><b>{p.name}</b><p>@{p.handle}</p></div>
        <div className="ql-buttons">
          {button('Accept','accept',p.code)}{button('Decline','decline',p.code)}
          {button('Block','block',p.code,null,'Block @'+p.handle+'?')}
        </div>
      </div>)}
    </section>}
    <div className="ql-bar">
      <h2><Users size={20}/> {arena ? 'Friends leaderboard' : 'Add a friend'}</h2>
      <button type="button" title="Refresh friends" aria-label="Refresh friends" disabled={disabled} onClick={() => void update()}>
        <RefreshCw size={16}/>
      </button>
    </div>
    {compact && !!friends.length && <div className="ql-bar"><b>Friends · {friends.length}</b><div className="ql-buttons">{friends.slice(0,3).map(p=><button key={p.code} onClick={()=>viewFriend?.(p.code)}>@{p.handle}</button>)}</div></div>}
    {data && arena && <div className="ql-group">
      <p>Lifetime online XP · Only friends who share XP appear here.</p>
      {ranking.map((p,i) => <div key={p.name} className="ql-bar"><b>{i+1}. {p.name}</b><span>{p.xp} XP</span></div>)}
      {ranking.length < 2 && <p>Invite a friend and enable XP sharing to compare your progress.</p>}
    </div>}
    {data && <>
      <form className="ql-bar ql-quick" onSubmit={e=>{e.preventDefault();send()}}>
        <label>Friend’s username
          <input value={target} onChange={e=>{setTarget(e.target.value); warn(''); announce('')}} placeholder="@username"
            autoCapitalize="none" autoComplete="off" maxLength={25} required spellCheck={false}/>
        </label>
        <button type="submit" className="ql-primary" disabled={disabled || !value || !!hint}>
          <UserPlus size={16}/> {accept?'Accept request':'Send request'}
        </button>
      </form>
      {hint && <p role="status">{hint}</p>}
      <div className="ql-bar ql-share">
        <div><strong>@{profile.handle}</strong>
          <p>{data.requests?'Adds one friend automatically · Valid for 7 days':'Enable requests in Friends → Privacy to use links.'}</p></div>
        <button type="button" disabled={disabled||!data.requests} onClick={copy}><Link2 size={17}/> Copy invite link</button>
      </div>
      {data.requests && fallback && <label>Copy this invite link<input readOnly value={fallback} onFocus={e => e.target.select()}/></label>}
      {legacy && <p>This older link needs a request. Send it to connect.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    <div role="status">{working ? 'Updating…' : status}</div>
    {data && <>
      {sent.length > 0 && <div className="ql-group">
        <h3>Sent requests · {sent.length}</h3>
        {sent.map(p => <div className="ql-bar" key={p.code}>
          <div><b>{p.name}</b><p>@{p.handle} · Waiting for reply</p></div>
          {button('Cancel request','cancel',p.code)}
        </div>)}
      </div>}
      {!compact && <>
      {data.maps.length > 0 && <div className="ql-group">
        <h3>Shared roadmaps</h3>
        {openMap && <p>Joining opens a personal copy on your Map. Turn on progress sharing to show your cat and topics to teammates.</p>}
        {data.maps.map(m => <div className="ql-bar" key={m.id+m.code}>
          <div><b>{m.title}</b><p>@{m.handle} · {m.joined ? 'Joined' : m.outgoing ? 'Invite sent' : 'Invited you'}</p></div>
          <div className="ql-buttons">
            {m.joined && openMap && <button disabled={disabled} onClick={()=>openMap(m.id)}>Open on Map</button>}
            {!m.outgoing && !m.joined && button('Join roadmap','join',m.code,m.id)}
            {button(m.outgoing ? m.joined ? 'Stop sharing' : 'Withdraw' : m.joined ? 'Leave' : 'Decline',
              m.outgoing ? 'withdraw' : 'leave', m.code, m.id, m.joined ? 'End shared access to '+m.title+'?' : '')}
          </div>
        </div>)}
      </div>}
      <div className="ql-group">
        <h3>Friends · {friends.length}</h3>
        {!friends.length && <p>No friends yet. Accepted requests will appear here.</p>}
        {(friends.length >= 5 || !!filter) && <label>Find a friend
          <input type="search" placeholder="Name or @username" value={filter} maxLength={32}
            onChange={e=>setFilter(e.target.value)}/>
        </label>}
        {!!friends.length && !matches.length && <p>No matches. Try their display name or username.</p>}
        {matches.map(p => {
          const available = owned.filter(m => !data.maps.some(inv => inv.id === m.id && inv.code === p.code))
          const notice = ' @' + p.handle + '? This also ends shared roadmap access between you.'
          return <details key={p.code}>
            <summary><b>{p.name}</b> · @{p.handle}{p.xp != null && ' · '+p.xp+' XP'}</summary>
            {viewFriend ? <button onClick={()=>viewFriend(p.code)}>View profile and invite</button> : available.length > 0 ? <form className="ql-bar" onSubmit={e => {
              e.preventDefault()
              void update('invite',p.code,String(new FormData(e.currentTarget).get('map')))
            }}>
              <label>Online roadmap<select name="map">{available.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
              <button type="submit" disabled={disabled}>Invite to roadmap</button>
            </form> : !owned.length && <p>Create an online roadmap to invite this friend.</p>}
            <div className="ql-buttons">{button('Remove','remove',p.code,null,'Remove'+notice)}
              {button('Block','block',p.code,null,'Block'+notice)}</div>
          </details>
        })}
        {!!matches.length && <p>Choose a friend to manage invitations. Each player keeps separate progress.</p>}
      </div>
      <details className="ql-group">
        <summary>Privacy and blocked players</summary>
        <label className="ql-switch"><input type="checkbox" checked={data.requests} disabled={disabled}
          onChange={() => update(data.requests ? 'requests_off' : 'requests_on')}/> Accept friend requests</label>
        <label className="ql-switch"><input type="checkbox" checked={data.shareXp} disabled={disabled}
          onChange={() => update(data.shareXp ? 'xp_off' : 'xp_on')}/> Share lifetime XP from previous online saves</label>
        {blocked.map(p => <div className="ql-bar" key={p.code}>@{p.handle}{button('Unblock','unblock',p.code)}</div>)}
      </details>
      </>}
    </>}
  </div>
}
