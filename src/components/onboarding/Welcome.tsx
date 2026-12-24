import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Compass, HardDrive, PawPrint } from 'lucide-react'
import { useGame } from '../../store/useGameStore'
import { CatAvatar } from '../cat/CatAvatar'
import { CatStyleSwitch } from '../cat/CatStyleSwitch'
import { OnlineLink } from '../../online/OnlineLink'
import { Appearance } from '../profile/Preferences'
import { useUsername } from '../../online/Username'
import { useHomeRace } from '../../online/Home'
import { Connect, ConnectButton } from '../../online/Connect'
import { Create } from '../../V5'
import { companions } from '../../data/companions'

const steps = ['identity', 'style', 'journey']

function Identity() {
  const home=useHomeRace()
  const {game: {profile}, set, updateProfile} = useGame()
  const [name, setName] = useState(profile.name === 'You' ? '' : profile.name)
  const [handle, setHandle] = useState(profile.username === 'player_' + profile.id.slice(-5).toLowerCase() ? '' : profile.username)
  const [error, warn] = useState('')
  const claim=useUsername({
    value:handle,change:v=>{setHandle(v);warn('')},api:home?.api,current:home?.account?.profile.handle,
    disabled:home?.auth.busy,saveError:home?.auth.error
  })
  const [customName, setCustomName] = useState(profile.catName !== profile.outfit.coat)
  async function next() {
    if(claim.blocked)return
    const username=claim.username
    if (!name.trim() || !profile.catName.trim()) return warn('Give yourself and your cat a name.')
    if(home?.account && (username!==home.account.profile.handle || name.trim()!==home.account.profile.display_name)){
      const before=home.account.profile
      if(!await home.auth.run(async api=>({account:await api.saveProfile(before,name,username)}))){
        warn('Couldn’t save this username. Try a different username or check your connection.')
        return
      }
    }
    updateProfile({ name: name.trim(), username, catName: profile.catName.trim() })
    set({ setup: 'style' })
  }
  return <form className="first-form" onSubmit={event => { event.preventDefault(); next() }}>
    <h1>Meet your companion</h1>
    <p>Friends add you by @username. Your display name can be different.</p>
    <div className="first-names">
      <label>Display name<input required maxLength={32} placeholder="Your name" value={name} onChange={e => setName(e.target.value)} /></label>
      {claim.field}
    </div>
    <CatStyleSwitch />
    <fieldset className="appearance-options companion-choices">
      <legend>Choose your cat</legend>
      <div className="choices">{companions.map(coat => {
        const outfit = { ...profile.outfit, coat }
        const selected = profile.outfit.coat === coat
        return <label className="choice starter-cat" key={coat}>
          <input type="radio" name="coat" aria-label={coat} checked={selected}
            onChange={() => updateProfile({outfit, catName: customName ? profile.catName : coat})} />
          <CatAvatar size={76} preview={outfit} />
          {coat}{selected && <Check aria-hidden />}
        </label>
      })}</div>
    </fieldset>
    <label>Cat name<input required maxLength={20} value={profile.catName} onChange={e => { setCustomName(true); updateProfile({catName:e.target.value}) }} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="black" disabled={claim.blocked || home?.auth.busy}>Continue <ArrowRight /></button>
  </form>
}

import { Restore } from '../../productivity/Backup'
export function Welcome() {
  const { setup, set, switchMode, game: {profile} } = useGame()
  const panel = useRef<HTMLDivElement>(null)
  const index = steps.indexOf(setup ?? '')
  useEffect(() => {
    panel.current?.focus({preventScroll:true})
    window.scrollTo(0,0)
  }, [setup])
  const home=useHomeRace()
  if(home && setup==='welcome' && new URLSearchParams(location.search).get('online')==='1')
    return <section className="ql-arrival">
      <div className="ql-bar"><h1>Questline</h1><a href="/">Back to local app</a></div>
      <Connect profile={profile} setup/>
    </section>
  return <div className="first-run" ref={panel} tabIndex={-1}>
    <section className="first-sheet" data-screen={setup} aria-label="Welcome to Questline">
      <div className="first-art" aria-hidden="true">
        <div className="first-pet"><CatAvatar mine size={156} interactive /></div>
      </div>
      <div className="first-content">
        <div className="first-heading">
          {index === -1 ? <div className="first-logo"><img src="./face.png" alt=""/>Questline</div> :
            <button onClick={() => set({setup:index === 0 ? 'welcome' : index === 1 ? 'identity' : 'style'})}><ArrowLeft/>{index === 2 ? 'Appearance' : 'Back'}</button>}
          {index >= 0 && <div className="first-steps" aria-label={'Step '+(index+1)+' of 3'}>
            {steps.map((step,i) => <i key={step} data-filled={i<=index}/>)}<code>{index+1} / 3</code>
          </div>}
        </div>
        {setup === 'welcome' && <div className="first-intro">
          <h1>Your journey<br/>starts here<span>.</span></h1>
          <p>Turn a goal into a roadmap, complete daily quests and earn rewards for your cat.</p>
          <button className="black" onClick={() => set({setup:'identity'})}>Start my own Questline <ArrowRight/></button>
          <button className="outline-btn" onClick={() => switchMode(true)}><Compass/> Explore the demo</button>
          <OnlineLink />
          <Restore/>
        </div>}
        {setup === 'identity' && <Identity />}
        {index > 0 && <ConnectButton profile={profile} setup/>}
        {setup === 'style' && <div className="first-form">
          <h1>Make it yours</h1>
          <Appearance />
          <button className="black" onClick={() => set({setup:'journey'})}>Choose your first activity <ArrowRight /></button>
        </div>}
        {setup === 'journey' && <Create first />}
        <p className="first-foot">{setup === 'welcome' ? <><HardDrive/> Saved on this device until you enable cloud save.</> :
          <><PawPrint/>{profile.catName.trim() || 'Your cat'} · {profile.catStyle}</>}</p>
      </div>
    </section>
  </div>
}
