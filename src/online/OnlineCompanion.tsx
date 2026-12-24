import { useState } from 'react'
import { companionFor, companions, type Companion } from '../data/companions'
import { CatPortrait } from '../components/cat/CatPortrait'
import { PoseButtons, StyleButtons, type Pose, type Style } from '../components/cat/CatControls'
import type { Identity } from '../backend/cloud'
import '../components/cat/companion.css'

// The cloud build must not import the local game store or start its save writer.
export function OnlineCompanion({ profile, busy, equip }: {
  profile: Identity
  busy: boolean
  equip: (name: Companion) => void
}) {
  const current = profile.cat_style
  const worn = companionFor(current.coat)
  const [selected, select] = useState(worn)
  const [pose, changePose] = useState<Pose>('auto')
  const preference = 'companion-view.' + profile.user_id
  const [style, setStyle] = useState<Style>(() => {
    try { return localStorage.getItem(preference) === '2D' ? '2D' : '3D' }
    catch { return '3D' }
  })
  function changeStyle(next: Style) {
    setStyle(next)
    try { localStorage.setItem(preference, next) } catch { /* Tab-only when storage is disabled. */ }
  }
  const outfit = {
    coat: selected,
    collar: typeof current.collar === 'string' ? current.collar : 'No collar',
    accessory: typeof current.accessory === 'string' ? current.accessory : 'None',
    effect: typeof current.effect === 'string' ? current.effect : 'No effect',
  }
  return <section className="online-companion">
    <div className="online-cat"><CatPortrait outfit={outfit} pose={pose} size={216} webgl={style === '3D'} /></div>
    <div>
      <h2>Companion</h2>
      <div className="tools">
        <select aria-label="Choose your cat" value={selected} onChange={event => select(companionFor(event.target.value))} disabled={busy}>
          {companions.map(name => <option key={name}>{name}</option>)}
        </select>
        <button type="button" className="primary" disabled={busy || selected === worn}
          onClick={() => equip(selected)}>
          {selected === worn ? 'Equipped' : 'Equip ' + selected}
        </button>
      </div>
      <StyleButtons style={style} change={changeStyle} />
      <PoseButtons pose={pose} change={changePose} />
    </div>
  </section>
}
