import { useEffect, useRef, useState } from 'react'
import { Check, Coins, Heart } from 'lucide-react'
import { goalFor, goalPayout, bonusInterval, bonusPrize, daysToAfford, equip, wardrobe, type Item } from '../../store/profile'
import { useGame } from '../../store/useGameStore'
import { CatAvatar } from '../cat/CatAvatar'
import { CatStyleSwitch } from '../cat/CatStyleSwitch'
import { PoseButtons, type Pose } from '../cat/CatControls'
import { Meter } from '../hud/TopHud'

export function DailyReward() {
  const g = useGame(s => s.game)
  const dailyGoal = goalFor(g)
  const paid = g.profile.claimedDay === g.lastDay
  return <div className="reward">
    <div className="row"><b>Daily goal</b><code>{Math.min(g.daily,dailyGoal)} / {dailyGoal} XP</code></div>
    <Meter value={Math.min(100, 100 * g.daily / dailyGoal)} />
    <p>{paid ? 'Collected today' : 'Daily reward'} <strong className="gold-count"><Coins /> +{goalPayout(g)}</strong></p>
  </div>
}

export function CatStudio() {
  const { game: { profile: p }, updateProfile, notify } = useGame()
  const [slot, setSlot] = useState<Item['slot']>('coat')
  const [item, select] = useState<Item>()
  const [name, rename] = useState(p.catName)
  const [petted, setPetted] = useState(false)
  const [pose, setPose] = useState<Pose>('auto')
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function pet() {
    setPetted(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPetted(false), 960)
  }

  const cost = item && !p.owned.includes(item.name) ? item.price : 0
  const remaining = daysToAfford(p, cost)
  const progress = p.goalDays % bonusInterval
  const preview = item ? { ...p.outfit, [item.slot]: item.name } : p.outfit
  const items = wardrobe.filter(i => i.slot === slot)

  function option(i: Item) {
    const worn = p.outfit[slot] === i.name
    const selected = item ? item === i : worn
    const coat = slot === 'coat'
    const outfit = { ...p.outfit, [slot]: i.name }
    // Coat swatches show the undressed design. The fitting area keeps the player's outfit.
    if (coat) Object.assign(outfit, { collar: 'No collar', accessory: 'None', effect: 'No effect' })
    return <button key={i.name} data-preview={selected} aria-pressed={selected} onClick={() => select(i)}>
      <CatAvatar preview={outfit} size={coat ? 96 : 108} pose={pose === 'auto' ? 'idle' : pose} />
      <b>{i.name}</b>
      {worn ? <code><Check /> Equipped</code> : !i.price ? <code>Free</code> : p.owned.includes(i.name) ?
        <code>Owned</code> : <code className="gold-count"><Coins /> {i.price}</code>}
    </button>
  }

  function apply() {
    if (!item) return
    const { profile: current, lastDay } = useGame.getState().game
    const next = equip(current, item, lastDay)
    if (current === next) return
    updateProfile(next)
    select(undefined)
    notify(cost ? item.name + ' purchased and equipped' : 'Look updated')
  }

  return <div className="profile-grid studio-shop">
    <section className="profile-panel fitting">
      <CatStyleSwitch />
      <button type="button" className="cat-stage" data-petted={petted} onClick={pet}
        aria-label={'Pet ' + p.catName} title={'Pet ' + p.catName}>
        <CatAvatar preview={preview} size={326} interactive pose={pose} petted={petted} />
        {petted && <Heart className="pet-heart" aria-hidden="true" />}
      </button>
      <PoseButtons pose={pose} change={setPose} />
      <form className="row" onSubmit={e => { e.preventDefault(); updateProfile({ catName: name.trim() }); notify('Name saved') }}>
        <input aria-label="Cat name" value={name} maxLength={24} onChange={e => rename(e.target.value)} />
        <button className="outline-btn" disabled={!name.trim() || name.trim() === p.catName}>Save</button>
      </form>
    </section>
    <section className="profile-panel studio-items">
      <div className="row"><h2>Cat Studio</h2><strong className="gold-count"><Coins /> {p.coins} gold</strong></div>
      <div className="profile-filters">{(['coat','collar','accessory','effect'] as const).map(key =>
        <button key={key} aria-pressed={key === slot} onClick={() => { setSlot(key); select(undefined) }}>{key === 'coat' ? 'Cats' : key}</button>)}</div>
      <div className={slot === 'coat' ? 'outfits kitten-grid' : 'outfits'}>{items.map(option)}</div>
      {item && item.name !== p.outfit[slot] && <div className="row buy">
        <button onClick={() => select(undefined)}>Cancel</button>
        <button onClick={apply} className="black" disabled={cost > p.coins}>
          {cost > p.coins ? (cost - p.coins) + ' more gold needed' : cost ? 'Buy & equip · ' + cost + ' gold' : 'Equip ' + item.name}
        </button>
      </div>}
      {remaining > 0 && <p>Reach your daily goal {remaining === 1 ? 'once more' : remaining + ' more times'} to afford {item?.name}.</p>}
    </section>
    <section className="profile-panel studio-rewards">
      <DailyReward />
      <div className="gold-bonus">
        <div className="row"><b>Goal bonus</b><code>{progress} / {bonusInterval}</code></div>
        <div aria-hidden="true">{Array.from({length:bonusInterval}, (_, i) => <i key={i} data-filled={i < progress} />)}</div>
        <p>Earn {bonusPrize} extra gold every {bonusInterval} daily goals. Missed days keep your progress.</p>
      </div>
      <details className="gold-log">
        <summary>Gold history</summary>
        {!p.wallet.length && <p>Your daily rewards and purchases will appear here.</p>}
        {p.wallet.map(({day, label, amount}, i) => <div className="row" key={i}>
          <small>{new Date(day * 86400000).toLocaleDateString('en', {month:'short',day:'numeric',timeZone:'UTC'})}</small>
          <span>{label}</span><code>{amount > 0 ? '+' : ''}{amount}</code>
        </div>)}
      </details>
    </section>
  </div>
}
