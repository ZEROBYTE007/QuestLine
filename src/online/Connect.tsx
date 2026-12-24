import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, LogOut, Users, X } from 'lucide-react'
import { useHomeRace, homeEnabled } from './Home'
import { useGame } from '../store/useGameStore'
import { ShareSettings } from './RaceView'
import { EmailLogin } from './EmailLogin'
import { FriendPanel, invitation } from './FriendPanel'
import { useUsername } from './Username'
import { CloudEntry } from './ActivityCenter'
import { errors } from './useSession'

type Props = { profile: {name: string; username: string}; setup?: boolean }

export function FriendsWidget({compact=false,setup=false}:{compact?:boolean;setup?:boolean}) {
  const home=useHomeRace()
  if(!home?.api || !home.account || !home.ready)return null
  if(!home.board)return <p role="status">{home.error || 'Loading friends…'} {home.error && <button onClick={home.retry}>Retry</button>}</p>
  return <>
    {home.error && <div className="ql-bar ql-share" role="alert">
      <span>{home.error} Showing your last update.</span>
      <button onClick={home.retry}>Retry</button>
    </div>}
    <FriendPanel key={home.code} compact={compact} api={home.api} account={home.account} busy={home.auth.busy||home.working||!navigator.onLine}
    snapshot={home.board} changed={home.refresh} openMap={home.openMap} viewFriend={setup?undefined:home.visit}
    refresh={()=>home.auth.run(async api=>({account:await api.bootstrap()}))}/>
  </>
}

function ClaimUsername({profile,arriving}:{profile:Props['profile'];arriving:boolean}) {
  const {api,auth,account}=useHomeRace()!
  const [value,change]=useState(arriving?'':profile.username)
  const claim=useUsername({value,change,api,disabled:auth.busy,saveError:auth.error})
  if(!account)return null
  return <form className="claim-name" onSubmit={event=>{
    event.preventDefault()
    if(claim.blocked || auth.busy)return
    const name=String(new FormData(event.currentTarget).get('name'))
    void auth.run(async api=>({account:await api.saveProfile(account.profile,name,claim.username)}))
  }}>
    <p>Friends add you by @username. Your display name can be different.</p>
    <label>Display name<input name="name" defaultValue={arriving?'':profile.name} maxLength={32} required/></label>
    {claim.field}
    <button type="submit" className="ql-primary" disabled={auth.busy||claim.blocked}>Save username</button>
  </form>
}

function Online({profile, setup}: Props) {
  const home=useHomeRace()!
  const {provider,auth}=home
  const arriving=useGame(s=>s.setup==='welcome')
  const {view, signedIn, admin, busy, error, current, connect, signOut} = auth
  const account = view?.account
  const online = account?.profile
  const suggested = home.needsName
  const signOutButton = signedIn && <button type="button" onClick={()=>{home.dismissLink();void signOut()}} disabled={busy}><LogOut size={15}/> Sign out</button>
  return <>
    {(home.ticket || invitation()) && !account && <div><h2>You’re invited</h2>
      <p>{home.ticket?'Sign in to automatically add this friend.':'Sign in to send a friend request.'}</p>
      {home.ticket && <button onClick={home.dismissLink}>Skip invitation</button>}</div>}
    {home.linkStatus && <div className="ql-bar ql-share" role="status"><b>{home.linkStatus}</b>
      {home.ticket && home.linkStatus.includes('retry') && <button onClick={home.retryLink}>Retry</button>}
      {!home.ticket && <button onClick={home.dismissLink}>Dismiss</button>}</div>}
    {(!home.ready || setup) && <div className="ql-bar">
      <h2>{account ? suggested ? "Choose your username" : online?.display_name : signedIn ? error === 'FORBIDDEN' ? 'Approval needed' : 'Your account' :
        busy ? 'Connecting…' : 'Sign in or sign up'}</h2>
      {signOutButton}
    </div>}
    {error && !(suggested && ['HANDLE_TAKEN','HANDLE_RESERVED'].includes(error)) && <p role="alert">{errors[error] ?? 'Unable to connect. Please try again.'}</p>}
    {!busy && !account && (signedIn ?
      <button className="ql-primary" type="button" onClick={() => connect(null)}>Check again</button> :
      <EmailLogin provider={provider} connected={() => connect(null)}/>)}
    {account && current.current && <>
      {suggested && <ClaimUsername key={home.code} profile={profile} arriving={arriving}/>}
      {home.ready && <CloudEntry/>}
      {home.ready && setup && (arriving ? <button className="ql-primary" disabled={busy} onClick={home.enter}>Continue to Map</button> :
        <p>Finish setup to start your own roadmap.</p>)}
      <FriendsWidget setup={setup}/>
      {!setup && home.ready && <ShareSettings/>}
      {home.ready && account.maps.length>0 && <details className="ql-group">
        <summary>Available roadmaps · {account.maps.length}</summary>
        {account.maps.map(m=><div key={m.id} className="ql-bar"><b>{m.title}</b>
          <button disabled={home.working} onClick={()=>home.openMap(m.id)}>Open on Map</button></div>)}
      </details>}
      {home.ready && <div className="ql-account">
        {!setup && <div className="ql-bar"><div><b>{online?.display_name}</b><p>Signed in as @{online?.handle}</p></div>{signOutButton}</div>}
        <div className="ql-buttons">
          {admin && <a href="/?online=1&admin=1">Admin dashboard <ArrowUpRight size={16}/></a>}
          <a href="/?online=1&library=1">Manage previous online saves <ArrowUpRight size={16}/></a>
        </div>
      </div>}
    </>}
    <p className="ql-foot">Sign-in is shared across tabs in this browser. Sign out on shared devices.</p>
  </>
}

export function Connect(props: Props) {
  const home=useHomeRace()
  const enabled = homeEnabled && !!home
  return <div className="ql-connect">
    {!enabled ? <>
      <h2>Invite friends</h2>
      <p>This copy saves your progress locally. Open Questline Online to sign in or sign up and invite friends.</p>
      <a href={import.meta.env?.VITE_ONLINE_ENABLED === 'true' ? '/?online=1' : 'https://preview-odom--questline.amplify.app/?online=1'}
        target="_blank" rel="noopener noreferrer">Open Questline Online <ArrowUpRight size={16}/></a>
    </> : <Online {...props}/>}
  </div>
}

export function ConnectButton({profile, setup}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="outline-btn ql-launch" onClick={() => {
      setOpen(true)
      ref.current?.showModal()
    }}><Users size={17}/> Sign in, sign up or invite friends</button>
    {createPortal(<dialog ref={ref} className="ql-dialog" aria-label="Online account and friends" onClose={() => setOpen(false)} onCancel={() => ref.current?.close()}
      onClick={e => { if (e.target === ref.current) ref.current.close() }}>
      {open && <article>
        <button type="button" className="close" aria-label="Close" onClick={() => ref.current?.close()}><X/></button>
        <Connect profile={profile} setup={setup}/>
      </article>}
    </dialog>, document.body)}
  </>
}
