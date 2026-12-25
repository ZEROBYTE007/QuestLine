import {Choice} from '../../productivity/Choice'
import { useAppearance } from '../../useAppearance'
import { useEffect, useRef, useState } from 'react'
import { useUsername } from '../../online/Username'
import { useHomeRace } from '../../online/Home'
import { errors } from '../../online/useSession'
import { ArrowLeft, Check, ChevronRight, Monitor, Moon, Sun, X } from 'lucide-react'
import { Help } from '../onboarding/Guide'
import { Restore } from '../../productivity/Backup'
import { ExportSave } from '../Recovery'
import { useGame } from '../../store/useGameStore'
import { clearHistory } from '../../store/inbox'
import { players } from './Friends'
import { CatAvatar } from '../cat/CatAvatar'
import { CatStyleSwitch } from '../cat/CatStyleSwitch'
import { OnlineLink } from '../../online/OnlineLink'

async function resize(file: File, banner: boolean) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = banner ? 1440 : 320
  canvas.height = banner ? 300 : 320
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height)
  const w = scale * image.width, h = scale * image.height
  canvas.getContext('2d')!.drawImage(image, (canvas.width-w)/2, (canvas.height-h)/2, w, h)
  image.close()
  return canvas.toDataURL('image/jpeg', .85)
}

function Account({ close }: { close: () => void }) {
  const { game: { profile: p, demo }, updateProfile } = useGame()
  const home=useHomeRace()
  const locked=!demo && p.linked && !home?.ready
  const [draft, change] = useState({name:p.name,username:p.username,status:p.status,bio:p.bio,photo:p.photo,banner:p.banner,usePhoto:p.usePhoto})
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const claim=useUsername({
    value:draft.username,change:v=>{change({...draft,username:v});warn('')},
    api:home?.api,current:home?.account?.profile.handle ?? (p.linked?p.username:undefined),
    disabled:locked||busy,saveError:home?.auth.error
  })
  async function upload(file: File, key: 'photo' | 'banner') {
    wait(true)
    try {
      const data = await resize(file, key === 'banner')
      change(d => ({ ...d, [key]:data, usePhoto:key === 'photo' || d.usePhoto }))
      warn('')
    } catch { warn('Choose a readable JPG, PNG or WebP image.') }
    finally { wait(false) }
  }
  return <form onSubmit={async e => {
    e.preventDefault()
    if(claim.blocked)return
    const username=claim.username
    if (!draft.name.trim()) return warn('Enter a display name.')
    if (demo && players.some(n => n.toLowerCase() === username)) return warn('That username is taken.')
    if(home?.account && (home.account.profile.handle!==username || home.account.profile.display_name!==draft.name.trim())){
      const before=home.account.profile
      wait(true)
      const ok=await home.auth.run(async api=>{
        try{return {account:await api.saveProfile(before,draft.name,username)}}
        catch(e){warn(errors[e instanceof Error?e.message:'']??'Could not save your username. Try again.');throw e}
      })
      wait(false)
      if(!ok)return
      void home.refresh()
    }
    updateProfile({...draft,name:draft.name.trim(),username})
    close()
  }}>
    <div className="account-preview profile-banner" style={draft.banner ? {backgroundImage:'url('+draft.banner+')'} : undefined}>
      {draft.usePhoto && draft.photo ? <img src={draft.photo} alt="Photo preview" /> : <CatAvatar mine size={88} />}
    </div>
    <div className="profile-filters">
      <button type="button" aria-pressed={!draft.usePhoto} onClick={() => change({...draft,usePhoto:false})}>Use cat</button>
      {draft.photo && <button type="button" aria-pressed={draft.usePhoto} onClick={() => change({...draft,usePhoto:true})}>Use photo</button>}
      {(['photo','banner'] as const).map(key => <label key={key}>Upload {key}
        <input className="sr-only" type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e => {
          const file = e.target.files?.[0]
          if (file) upload(file,key)
          e.target.value = ''
        }} />
      </label>)}
      {draft.banner && <button type="button" onClick={() => change({...draft,banner:''})}>Reset banner</button>}
    </div>
    {locked && <p>Sign in to change your name or username.</p>}
    <label>Display name<input disabled={locked||busy} value={draft.name} maxLength={32}
      onChange={e=>change({...draft,name:e.target.value})}/></label>
    {claim.field}
    {(['status','bio'] as const).map(k => <label key={k}>{k}
      <input disabled={busy} value={draft[k]} maxLength={{status:60,bio:180}[k]} onChange={e => change({...draft,[k]:e.target.value})} />
    </label>)}
    {error && <p role="alert">{error}</p>}
    <button className="black" disabled={claim.blocked || busy || home?.auth.busy}>{busy ? 'Please wait…' : 'Save profile'}</button>
  </form>
}

function VisibilityPreview() {
  const { game:g } = useGame()
  const p = g.profile
  const [visitor, setVisitor] = useState('Non-friend')
  const visible = p.visibility === 'Public' || (p.visibility === 'Friends' && visitor === 'Friend')
  return <details>
    <summary>Preview my profile</summary>
    <div className="profile-preview">
      <div className="profile-filters">
        {['Friend','Non-friend'].map(v =>
          <button key={v} aria-pressed={visitor === v} onClick={() => setVisitor(v)}>{v}</button>)}
      </div>
      <b>{p.name} · @{p.username}</b>
      <code>{p.id}{p.online && ' · Online'}</code>
      {visible ? <>
        <p>{p.status}</p><p>{p.bio}</p>
        <b>{p.title} · {g.lifetimeXp} lifetime XP · {g.streak} day streak</b>
      </> : <p>This profile is private.</p>}
    </div>
  </details>
}

function Storage({ close }: { close: () => void }) {
  const { game, reset, saving } = useGame()
  const [id, select] = useState('')
  const [confirm, ask] = useState('')
  const threads = game.social!.threads
  const title = threads.find(t => t.id === id)?.title
  const warning = useGame(s => s.storageWarning)
  return <>
    {game.demo && <><label>Chat history<Choice value={id} onChange={e => { select(e.target.value); ask('') }}>
      <option value="">All chats in this profile</option>
      {threads.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
    </Choice></label>
    <button className="outline-btn" onClick={() => ask('clear')}>{id ? 'Clear conversation' : 'Clear all chat history'}</button></>}
    {!game.demo&&<button className="outline-btn" onClick={()=>{close();useGame.getState().set({center:'Cloud save'})}}>Cloud save</button>}
    <ExportSave label="Export local data" /><Restore close={close}/>
    {warning ? <p role="alert">{warning}</p> : <p role="status">{saving ? 'Saving…' : 'Saved locally on this device'}</p>}
    <button onClick={() => ask('reset')}>{game.demo ? 'Reset demo' : 'Reset local account'}</button>
    {confirm && <div className="confirm-panel" role="alert">
      <b>{confirm === 'reset' ? (game.demo ? 'Reset the sample map and all demo progress? Your personal profile will stay unchanged.' : 'Reset this device’s profile, maps, coins, chats and progress? Your demo and cloud save will stay unchanged.') :
        id ? 'Clear your history with '+title+'?' : 'Clear all direct messages, group histories and message requests in this profile?'}</b>
      <p>This cannot be undone.</p>
      <div className="row"><button onClick={() => ask('')}>Cancel</button>
        <button className="black" onClick={() => { if (confirm === 'reset') reset(); else clearHistory(id); close() }}>Confirm {confirm}</button>
      </div>
    </div>}
  </>
}

const themeIcons = { System: Monitor, Light: Sun, Dark: Moon }

export function Appearance() {
  const { game: { profile }, updateProfile } = useGame()
  const { accent, monochrome } = useAppearance(profile)
  const accents = ['Gold', 'Sage', monochrome, 'Rose']
  return <>
    <fieldset className="appearance-options">
      <legend>Theme</legend>
      <div className="choices">
        {Object.entries(themeIcons).map(([name, Icon]) => (
          <label key={name} className="choice">
            <input type="radio" name="theme" value={name} checked={profile.theme === name}
              onChange={() => updateProfile({theme:name})} />
            <Icon aria-hidden="true" />{name}
          </label>
        ))}
      </div>
    </fieldset>
    <fieldset className="appearance-options">
      <legend>Accent color</legend>
      <div className="choices">
        {accents.map(name => (
          <label key={name} className="choice">
            <input type="radio" name="accent" value={name} checked={accent === name}
              onChange={() => updateProfile({accent: name === monochrome ? 'Black' : name})} />
            <span className="swatch" data-accent={name} aria-hidden="true">
              {accent === name && <Check />}
            </span>
            {name}
          </label>
        ))}
      </div>
    </fieldset>
    <CatStyleSwitch />
    <fieldset className="appearance-options">
      <legend>Daily XP goal</legend>
      <div className="choices">
        {[100,250,400].map(goal => <label className="choice" key={goal}>
          <input type="radio" name="goal" value={goal} checked={profile.goal === goal} onChange={() => updateProfile({goal})}/>
          {goal} XP
        </label>)}
      </div>
    </fieldset>
  </>
}

export function Preferences({initial,close}: {initial:string;close:()=>void}) {
  const { game:g, updateProfile, save } = useGame()
  const home=useHomeRace()
  const p = g.profile
  const dialog = useRef<HTMLDialogElement>(null)
  const [page, go] = useState(initial)
  useEffect(() => { dialog.current?.showModal() }, [])
  function select(label:string, key:'visibility'|'messages', options:string[]) {
    return <label>{label}<Choice value={p[key]} onChange={e => updateProfile({[key]:e.target.value})}>
      {options.map(value => <option key={value}>{value}</option>)}
    </Choice></label>
  }
  function toggle(label:string, key:'online'|'timer'|'animations'|'friendRequests'|'sounds'|'readReceipts'|'achievementAlerts'|'chatAlerts') {
    return <label className="row">{label}<input type="checkbox" checked={p[key]} onChange={e => updateProfile({[key]:e.target.checked})} /></label>
  }
  return <dialog className="prefs" aria-label={page} ref={dialog} onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <article>
      <div className="row">
        {page !== 'Settings' && <button aria-label="Back to settings" onClick={() => go('Settings')}><ArrowLeft /></button>}
        <h1>{page}</h1><button aria-label="Close settings" onClick={close}><X /></button>
      </div>
      {page === 'Settings' && ['Account','Appearance','Features','Privacy','Notifications',g.demo ? 'Chat & data' : 'Local data','Help & support'].map(name =>
        <button key={name} className="row pref-link" onClick={() => go(name)}>{name}<ChevronRight /></button>)}
      {page === 'Settings' && (home?.account ? <button className="outline-btn" onClick={()=>{close();useGame.getState().set({page:'Profile',profileTab:'Friends'})}}>Manage account &amp; friends</button> : <OnlineLink />)}
      {page === 'Settings' && <button className="outline-btn" onClick={() => go('Switch profile')}>{g.demo ? 'Exit demo' : 'Explore the demo'}</button>}
      {page === 'Switch profile' && <>
        <p>{g.demo ? 'Your demo progress will stay here. Return to your own Questline or start a new profile if this is your first visit.' : 'Try a sample roadmap and social features in a separate save. Your personal progress stays here.'}</p>
        <button className="black" onClick={() => {close(); useGame.getState().switchMode(!g.demo)}}>{g.demo ? 'Exit demo' : 'Open demo'}</button>
      </>}
      {page === 'Help & support' && <Help close={close}/>}
      {page === 'Account' && <Account close={close} />}
      {page === 'Appearance' && <>
        <Appearance />
        {toggle('Animations','animations')}
      </>}
      {page === 'Features' && <>
        {toggle('Focus timer','timer')}
        {toggle('Quest and focus sounds','sounds')}
        {g.demo && <label className="row">Show other cats on map<input type="checkbox" checked={!g.hideCats} onChange={() => save({hideCats:!g.hideCats})} /></label>}
      </>}
      {page === 'Privacy' && !g.demo && <>
        <p>Cloud saves exclude your private notes and proof history. Posts and photos you publish in Social are visible to friends. Messages go to chat participants.</p>
        {toggle('Share read receipts and typing on this device','readReceipts')}
        <button className="outline-btn" onClick={() => { close(); useGame.getState().set({page:'Profile',profileTab:'Friends'}) }}>Friends and privacy</button>
      </>}
      {page === 'Privacy' && g.demo && <>
        {select('Profile visibility','visibility',['Public','Friends','Private'])}
        <VisibilityPreview />
        {select('Who can message me','messages',['Friends only','Everyone','Message requests','Nobody'])}
        {toggle('Accept friend requests','friendRequests')}
        {toggle('Show online status','online')}
        {toggle('Read receipts','readReceipts')}
        <label>Default map visibility<Choice value={g.privacy} onChange={e => save({privacy:e.target.value})}>
          {['Private','Friends','Public'].map(v => <option key={v}>{v}</option>)}
        </Choice></label>
        <p>Messages and invites stay on this device.</p>
      </>}
      {page === 'Notifications' && <>
        {g.demo && <label className="row">Request badges<input type="checkbox" checked={g.allowInvites} onChange={() => save({allowInvites:!g.allowInvites})} /></label>}
        {toggle('New message alerts','chatAlerts')}
        {toggle('Badge unlocks','achievementAlerts')}
      </>}
      {(page === 'Chat & data' || page === 'Local data') && <Storage close={close} />}
    </article>
  </dialog>
}
