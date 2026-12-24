import {levelFor} from '../../store/profile'
import { useState } from 'react'
import { Award, Check, Coins, Copy, Lock, Pencil, Settings } from 'lucide-react'
import { categories } from '../../data/mockData'
import { useGame } from '../../store/useGameStore'
import { inboxCount, titles } from '../../store/profile'
import { CatAvatar } from '../cat/CatAvatar'
import { CatStudio } from './CatStudio'
import { SeasonProgress, TrophyCase } from './SeasonProgress'
import { Notebook } from '../social/Community'
import { Friends, Inbox } from './Friends'
import { ActivityGrid } from './ActivityGrid'
import { useHomeRace } from '../../online/Home'
import { Connect, FriendsWidget } from '../../online/Connect'
import { ProfileTools } from '../../online/ActivityCenter'
import { Preferences } from './Preferences'

export function Radar({data}:{data?:Pick<import('../../types/game').Game,'stats'|'streak'>}) {
  const local = useGame(s => s.game)
  const g = data ?? local
  const values = [...categories.map(c => g.stats[c]), g.streak * 20]
  const max = Math.max(400, ...values)
  function point(i: number, radius: number) {
    const a = i * 2 * Math.PI / 5
    return [175 + Math.sin(a) * radius, 136 - Math.cos(a) * radius]
  }
  return <svg viewBox="0 0 350 262" className="radar" role="img" aria-label="Skill radar">
    {[20,40,60,80,100].map(r => <polygon key={r} points={values.map((_,i) => point(i,r).join(',')).join(' ')} fill="none" stroke="var(--line)" />)}
    <polygon points={values.map((v,i) => point(i,100*v/max).join(',')).join(' ')} stroke="var(--accent-ink)" strokeWidth="2" fill="var(--accent)" fillOpacity=".32" />
    {[...categories,'Consistency'].map((name,i) => <text key={name} x={point(i,129)[0]} y={point(i,121)[1]} fill="currentColor" textAnchor="middle" fontSize="12">{name}</text>)}
  </svg>
}

function Overview() {
  const { game: g, updateProfile } = useGame()
  const p = g.profile
  return <div className="profile-grid overview-grid">
    <SeasonProgress />
    <ActivityGrid log={g.focusLog} days={g.activityDays ?? {}} today={g.lastDay} />
    <section className="profile-panel">
      <div className="row"><h2>Badges & titles</h2><code>{p.badges.length} / {titles.length}</code></div>
      {titles.map(t => {
        const earned = p.badges.includes(t.name)
        return <button key={t.name} className="badge-row" disabled={!earned} onClick={() => updateProfile({ title: t.name })}>
          {earned ? <Award /> : <Lock />}<span><b>{t.name}</b><p>{t.hint}</p></span>
          {p.title === t.name ? <Check aria-label="Current title" /> : earned && <code>Use title</code>}
        </button>
      })}
    </section>
    <TrophyCase />
    <section className="profile-panel"><h2>Skill radar</h2><Radar /></section>
  </div>
}

export function ProfileView() {
  const { game: g, profileTab: requested = 'Overview', set, notify } = useGame()
  const p = g.profile
  const tab = requested === 'Notes' && g.demo ? 'Overview' : requested === 'Inbox' && !g.demo ? 'Friends' : requested
  const home=useHomeRace()
  const [settings, open] = useState('')
  async function copy() {
    const value='@'+p.username
    try { await navigator.clipboard.writeText(value); notify('Username copied') }
    catch { window.prompt('Copy username', value) }
  }
  return <section className="view player-profile">
    <div className="identity">
      <div className="profile-banner" style={p.banner ? { backgroundImage: 'url(' + p.banner + ')' } : undefined}>
        <button className="gear" aria-label="Settings" title="Settings" onClick={() => open('Settings')}><Settings /></button>
      </div>
      <div className="profile-info">
        <div className="profile-avatar" title={p.usePhoto ? p.name : p.catName}>
          {p.usePhoto && p.photo ? <img src={p.photo} alt={p.name} /> : <CatAvatar mine size={108} />}
          {g.demo && p.online && <i aria-label="Online" />}
        </div>
        <div className="player-name">
          <h1>{p.name}</h1><p>{g.demo ? "Demo" : home?.ready ? "Signed in" : home?.needsName ? "Finish signup" : "Offline profile"} · Lv. {levelFor(g)} · {p.title}</p>
          {home?.ready || (!g.demo && p.linked) ? <button onClick={copy} title="Copy username"><code>@{p.username}</code><Copy /></button> : <code>@{p.username}</code>}
        </div>
        <div className="profile-actions">
          <button className="gold-count" onClick={() => set({ profileTab: 'Cat Studio' })}><Coins /> {p.coins} gold</button>
          {!g.demo && <button className="outline-btn" onClick={() => set({profileTab:'Friends'})}>{home?.requests ? "Requests · "+home.requests : home?.ready ? "Manage friends" : "Sign in & add friends"}</button>}
          <button className="outline-btn" onClick={() => open('Account')}><Pencil /> Edit profile</button>
        </div>
      </div>
      {(p.status || p.bio) && <div className="profile-bio"><b>{p.status}</b><p>{p.bio}</p></div>}
      <div className="profile-tabs">
        {(['Overview','Friends','Inbox','Notes','Cat Studio'] as const).filter(name => name !== (g.demo ? 'Notes' : 'Inbox')).map(name =>
          <button key={name} aria-current={name === tab ? 'page' : undefined} onClick={() => set({profileTab:name})}>
            {name}{name === 'Inbox' && inboxCount(g) > 0 && <code>{inboxCount(g)}</code>}
          </button>)}
      </div>
    </div>
    {tab==='Overview' && <ProfileTools/>}
    {tab==='Overview' && !g.demo && home?.ready && <section className="ql-connect profile-quick"><FriendsWidget compact/></section>}
    {tab === 'Overview' ? <Overview /> : tab === 'Cat Studio' ? <CatStudio /> : tab === 'Notes' ? <Notebook /> : !g.demo ? <Connect profile={p}/> : tab === 'Friends' ? <Friends /> : <Inbox />}
    {settings && <Preferences initial={settings} close={() => open('')} />}
  </section>
}
