import { useId } from 'react'
import { ArrowUpRight, ChevronRight, Flame, Sparkles, Trophy } from 'lucide-react'
import { useGame } from '../../store/useGameStore'
import { formatXP, ladder, levelFor, levelProgress, levelSize, rankInfo, seasonDays } from '../../store/season'
import { Meter } from '../hud/TopHud'
import { DailyReward } from './CatStudio'

export function Crest({ xp, size = 72 }: { xp: number; size?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const { color, tier, division } = rankInfo(xp)
  const stars = tier >= 6 ? 3 : division + 1
  return <svg aria-hidden="true" className="rank-crest" width={size} height={size}
    viewBox="0 0 120 112" style={{ color }}>
    <defs>
      <linearGradient id={id} x1="0" x2=".65" y1="0" y2="1">
        <stop stopColor="#fff5db" /><stop offset=".35" stopColor="currentColor" />
        <stop offset=".58" stopColor="#fff6e3" /><stop offset=".61" stopColor="currentColor" />
        <stop offset="1" stopColor="currentColor" />
      </linearGradient>
    </defs>
    <g fill={'url(#'+id+')'} stroke="#1e1e21" strokeWidth="1.5" strokeLinejoin="round">
      {[1,-1].map((side) => <g key={side} transform={side === 1 ? '' : 'translate(120 0) scale(-1 1)'}>
        <path d="M34 43 4 29 12 49 35 62 14 56 22 72 43 80Z" />
        {tier >= 3 && <path d="M34 39 10 25 15 11 44 29Z" />}
      </g>)}
      <path d="M60 5 100 24 94 73 60 105 26 73 20 24Z" strokeWidth="2" />
      <path d="M60 13 93 29 87 70 60 96 33 70 27 29Z" fill="#232321" stroke="currentColor" />
      <path d="M60 19 87 33 82 66 60 88 38 66 33 33Z" fill="currentColor" opacity=".17"/>
      <path d="M40 54 42 34 54 42Q60 40 66 42L78 34 80 54Q85 73 60 76Q35 73 40 54Z" />
      <path d="M47 55Q53 53 55 60Q49 62 47 55M73 55Q67 53 65 60Q71 62 73 55M58 64H62L60 66Z" fill="#232321" />
      {Array.from({ length: stars }, (_, i) => <path key={i}
        transform={'translate('+(60+(i-(stars-1)/2)*13)+' 29)'}
        d="M0 -6 2 -2 6 0 2 2 0 6 -2 2 -6 0 -2 -2Z" stroke="none"/>)}
      {tier >= 5 && <path d="M42 15 36 1 51 9 60 1 69 9 84 1 78 15 60 9Z" />}
    </g>
  </svg>
}

export function RankMeter({ xp }: { xp: number }) {
  const info = rankInfo(xp)
  return <div className="rank-meter">
    <div className="row"><b>{info.name}</b><code>{formatXP(xp)} XP</code></div>
    <Meter value={info.progress} />
    <p>{info.next ? formatXP(info.remaining)+' XP to '+info.next.name : 'Apex reached · Highest rank'}</p>
  </div>
}

export function SeasonProgress() {
  const { game: g, showRecap } = useGame()
  const level = levelFor(g)
  return <section className="profile-panel player-progress">
    <div className="progress-title">
      <h2>Season {g.seasonNumber}</h2><small>Day {g.day} of {seasonDays}</small>
      <button onClick={() => showRecap()}>Season recap <ArrowUpRight /></button>
    </div>
    <div className="progress-cards">
      <button className="rank-snapshot" onClick={() => showRecap()}>
        <Crest xp={g.xp} size={82} />
        <div><small>Season rank</small><RankMeter xp={g.xp}/></div>
      </button>
      <div className="profile-level">
        <div className="row"><small>Lifetime XP</small><code><Flame />{g.streak}d streak</code></div>
        <div className="row"><b>Level {level}</b><code>{formatXP(g.lifetimeXp)} XP</code></div>
        <Meter value={levelProgress(g)} />
        <p>{levelSize - g.lifetimeXp % levelSize} XP to level {level + 1}</p>
      </div>
      <DailyReward />
    </div>
  </section>
}

export function TrophyCase() {
  const { game: g, showRecap, set } = useGame()
  const proofs = g.proofs.filter((proof) => proof.name === 'You')
  return <section className="profile-panel">
    <div className="row"><h2>Trophy case</h2><button onClick={() => showRecap()}>Season {g.seasonNumber} <ChevronRight/></button></div>
    {g.seasonHistory.map((record) =>
      <button className="result-row" key={record.number} onClick={() => showRecap(record.number)}>
        <Crest xp={record.xp} size={44} />
        <span><small>Season {record.number}</small><b>{record.rank}</b></span>
        <code>{formatXP(record.xp)} XP</code><ChevronRight />
      </button>)}
    {!g.seasonHistory.length && !proofs.length &&
      <div className="empty-action">Finish a season or defeat a boss to collect your first trophy.
        <button className="outline-btn" onClick={() => set({page:'Map'})}>Open map</button></div>}
    {proofs.map((proof,i) => <div key={i} className="trophy"><Trophy />{proof.title}</div>)}
  </section>
}

export function RankLadder({ xp }: { xp: number }) {
  const current = rankInfo(xp)
  const tiers = ladder.filter((r) => r.division === 0)
  return <div className="season-ladder">
    <div className="ladder-head">
      <span>Season XP</span><span>III</span><span>II</span><span>I</span>
    </div>
    {tiers.map((tier) => <div key={tier.name} className="ladder-line">
      <div><Crest size={33} xp={tier.floor} /><b>{tier.name.replace(/ III$/, '')}</b></div>
      {ladder.filter((r) => r.tier === tier.tier).map((r) =>
        <code key={r.name} aria-label={r.name + ' from ' + formatXP(r.floor) + ' XP'}
          aria-current={r.name === current.name ? 'step' : undefined}
          data-reached={r.floor <= xp}>{formatXP(r.floor)}</code>)}
    </div>)}
    <p><Sparkles /> Your current division is highlighted. Each number is the total season XP needed to enter that division.</p>
  </div>
}
