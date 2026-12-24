import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, LogOut, Users, X } from 'lucide-react'
import { useHomeRace, homeEnabled } from './Home'
import { useGame } from '../store/useGameStore'
import { ShareSettings } from './RaceView'
import { EmailLogin } from './EmailLogin'
import { FriendPanel, invitation } from './FriendPanel'
import { errors } from './useSession'

type Props = { profile: {name: string; username: string}; arena?: boolean; setup?: boolean }

function Online({profile, setup}: Props) {
  const home=useHomeRace()!
  const {provider,auth}=home
  const arriving=useGame(s=>s.setup==='welcome')
  const {view, signedIn, admin, busy, error, current, connect, signOut, run} = auth
  const account = view?.account
  const online = account?.profile
  const suggested = online?.display_name === 'Player' && /^player_[a-f0-9]{12}$/.test(online.handle)
  return <>
    {invitation() && !account && <div><h2>You’re invited</h2><p>Sign in to connect with {invitation()} on your Map.</p></div>}
    <div className="ql-bar">
      <h2>{account ? online?.display_name : signedIn ? error === 'FORBIDDEN' ? 'Approval needed' : 'Your account' :
        busy ? 'Connecting…' : 'Sign in or sign up'}</h2>
      {signedIn && <button type="button" onClick={signOut} disabled={busy}><LogOut size={15}/> Sign out</button>}
    </div>
    {error && <p role="alert">{errors[error] ?? 'Unable to connect. Please try again.'}</p>}
    {!busy && !account && (signedIn ?
      <button className="ql-primary" type="button" onClick={() => connect(null)}>Check again</button> :
      <EmailLogin provider={provider} connected={() => connect(null)}/>)}
    {account && current.current && <>
      {suggested && <form className="ql-bar" onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void run(async api => ({account: await api.saveProfile(account.profile, String(values.get('name')), String(values.get('handle')))}))
      }}>
        <p>{arriving?'Choose your display name and username so friends can find you.':'Use your local name and username online so friends can find you. You can edit them here first.'}</p>
        <label>Online name<input name="name" defaultValue={arriving?'':profile.name} maxLength={32} required/></label>
        <label>Online username<input name="handle" defaultValue={arriving?'':profile.username} maxLength={24}
          pattern="[a-zA-Z0-9_]{3,24}" autoCapitalize="none" required/></label>
        <button type="submit" className="ql-primary" disabled={busy}>Save online profile</button>
      </form>}
      <div className="ql-buttons">
        {arriving ? <button className="ql-primary" disabled={suggested||busy} onClick={home.enter}>Continue to Map</button> :
          setup ? <p>Finish setup to start your own roadmap.</p> : <button onClick={()=>useGame.getState().set({page:'Map',dialog:'',selected:''})}>Go to Map <ArrowUpRight size={16}/></button>}
        {admin && <a href="/?online=1&admin=1">Admin dashboard <ArrowUpRight size={16}/></a>}
      </div>
      {!setup && <ShareSettings/>}
      <FriendPanel api={current.current} account={account} busy={busy||home.working} changed={home.refresh} openMap={home.openMap} viewFriend={setup?undefined:home.visit}
        refresh={() => run(async api => ({account: await api.bootstrap()}))}/>
      {account.maps.length>0 && <details className="ql-group">
        <summary>Available roadmaps · {account.maps.length}</summary>
        {account.maps.map(m=><div key={m.id} className="ql-bar"><b>{m.title}</b>
          <button disabled={home.working} onClick={()=>home.openMap(m.id)}>Open on Map</button></div>)}
      </details>}
      <a href="/?online=1&library=1">Manage previous online saves <ArrowUpRight size={16}/></a>
    </>}
    <p className="ql-foot">Your personal save stays on this device. You choose what friends see.</p>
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
