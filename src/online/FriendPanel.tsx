import { useEffect, useRef, useState } from 'react'
import { Link2, RefreshCw, UserPlus, Users } from 'lucide-react'
import type { CloudAdapter, CloudSession, FriendSnapshot } from '../backend/cloud'

export function invitation() {
  const fromUrl=new URLSearchParams(location.search).get('friend')
  if(fromUrl && /^Q[0-9a-f]{9}$/i.test(fromUrl))return fromUrl.toUpperCase()
  return /^#friend=(Q[0-9a-f]{9})$/i.exec(location.hash)?.[1].toUpperCase() ?? ''
}

const problems: Record<string, string> = {
  SELF_REQUEST: 'That’s your own ID. Copy your invite link to share it with a friend.',
  UNAVAILABLE: 'Request unavailable. Check the online ID or username and ask your friend to enable requests.',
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
  changed?:()=>void
  openMap?:(id:string)=>Promise<boolean>
  arena?: boolean
}

export function FriendPanel({api, account, refresh, busy, arena, changed, openMap, viewFriend}: Props) {
  const {profile, maps, player} = account
  const [data, setData] = useState<FriendSnapshot>()
  const [working, setWorking] = useState(false)
  const [error, warn] = useState('')
  const [message, announce] = useState('')
  const [target, setTarget] = useState(invitation)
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
        changed?.()
        if (action === 'request') {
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
      const next = await api.friends()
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
    void update()
    return () => { generation.current++ }
  }, [api, account])

  async function copy() {
    const link = new URL('/?online=1#friend=' + profile.player_code, location.href).href
    try {
      await navigator.clipboard.writeText(link)
      setFallback('')
      announce('Invite link copied')
    } catch {
      setFallback(link)
    }
  }

  const people = data?.people ?? []
  const friends = people.filter(p => p.state === 'friends')
  const requests = people.filter(p => p.state === 'received' || p.state === 'sent')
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
    <div className="ql-bar">
      <h2><Users size={20}/> {arena ? 'Friends leaderboard' : 'Invite friends'}</h2>
      <button type="button" title="Refresh friends" aria-label="Refresh friends" disabled={disabled} onClick={() => {changed?.(); void update()}}>
        <RefreshCw size={16}/>
      </button>
    </div>
    {data && arena && <div className="ql-group">
      <p>Lifetime online XP · Only friends who share XP appear here.</p>
      {ranking.map((p,i) => <div key={p.name} className="ql-bar"><b>{i+1}. {p.name}</b><span>{p.xp} XP</span></div>)}
      {ranking.length < 2 && <p>Invite a friend and enable XP sharing to compare your progress.</p>}
    </div>}
    {data && <>
      <div className="ql-bar ql-share">
        <div><strong>@{profile.handle}</strong><p>Online ID · {profile.player_code}</p></div>
        <button type="button" disabled={!data.requests} onClick={copy}><Link2 size={17}/> Copy invite link</button>
      </div>
      {!data.requests && <p>Turn on friend requests under Privacy to share your link.</p>}
      {data.requests && fallback && <label>Copy this invite link<input readOnly value={fallback} onFocus={e => e.target.select()}/></label>}
      <form className="ql-bar" onSubmit={e => {
        e.preventDefault()
        const value = target.trim()
        if (!disabled && value) void update('request', /^Q[0-9a-f]{9}$/i.test(value) || value.startsWith('@') ? value : '@' + value)
      }}>
        <label>Friend’s online username or ID
          <input value={target} onChange={e => setTarget(e.target.value)} placeholder="@username or player ID"
            autoCapitalize="none" maxLength={25} required spellCheck={false}/>
        </label>
        <button type="submit" className="ql-primary" disabled={disabled || !target.trim()}><UserPlus size={16}/> Send request</button>
      </form>
      <p>{invitation() ? 'Check the ID and send a request to accept this invitation.' :
        'If your friend hasn’t joined yet, send them your link. They can sign up and connect after beta approval.'}</p>
    </>}
    {error && <p role="alert">{error}</p>}
    <div role="status">{working ? 'Updating…' : message}</div>
    {data && <>
      {requests.length > 0 && <div className="ql-group">
        <h3>Requests · {requests.length}</h3>
        {requests.map(p => <div className="ql-bar" key={p.code}>
          <div><b>{p.name}</b><p>@{p.handle} · {p.state === 'sent' ? 'Waiting for reply' : 'Wants to connect'}</p></div>
          {p.state === 'sent' ? button('Cancel request','cancel',p.code) :
            <div className="ql-buttons">{button('Accept','accept',p.code)}{button('Decline','decline',p.code)}
              {button('Block','block',p.code,null,'Block @'+p.handle+'?')}</div>}
        </div>)}
      </div>}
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
        {friends.map(p => {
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
        {!!friends.length && <p>Choose a friend to manage invitations. Each player keeps separate progress.</p>}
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
  </div>
}
