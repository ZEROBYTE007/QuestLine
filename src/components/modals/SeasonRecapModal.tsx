import { useEffect, useState } from 'react'
import { CheckCircle2, ChevronRight, Coins, Crown, Flame, Trophy, Zap } from 'lucide-react'
import { useGame } from '../../store/useGameStore'
import { dailyCap, dueRecap, formatXP, levelFor, levelProgress, levelSize, rank, rankInfo,
  seasonDays, summary, type SeasonResult } from '../../store/season'
import { goalFor, goalPayout } from '../../store/profile'
import { Crest, RankLadder } from '../profile/SeasonProgress'
import { Meter } from '../hud/TopHud'
import { Copy } from './ShareInviteModal'

const dateLabel = (day: number) => new Date(day * 86400000).toLocaleDateString('en', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
})

// Queue a single recap. Wait for onboarding, pending proofs and native dialogs to finish.
export function SeasonMonitor() {
  const { game, showRecap, dialog, qRequest, setup } = useGame()
  const due = dueRecap(game)
  useEffect(() => {
    if (!due || dialog || qRequest || setup) return
    function ready() {
      if (document.visibilityState === 'hidden' || document.querySelector('dialog[open]')) return
      const s = useGame.getState()
      if (!s.dialog && !s.setup && !s.qRequest && dueRecap(s.game) === due) showRecap(due)
    }
    const observer = new MutationObserver(ready)
    observer.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['open']})
    document.addEventListener('visibilitychange',ready)
    ready()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange',ready)
    }
  }, [due, dialog, qRequest, setup, showRecap])
  return null
}

function Scorecard({ result }: { result: SeasonResult }) {
  return <div className="season-scores">
    <div><CheckCircle2 /><b>{formatXP(result.tasks)}</b><span>Quests</span></div>
    <div><Crown /><b>{result.bosses}</b><span>Bosses</span></div>
    <div><Coins /><b>{formatXP(result.gold)}</b><span>Gold earned</span></div>
    <div><Trophy /><b>{rank(result.peak)}</b><span>Peak rank</span></div>
  </div>
}

export function SeasonRecapModal() {
  const { game: g, recapSeason, set, showRecap, startSeason, storageWarning } = useGame()
  const [tab, select] = useState('Overview')
  const [confirm, ask] = useState(false)
  const past = g.seasonHistory.find((s) => s.number === recapSeason)
  const result = past ?? summary(g)
  const info = rankInfo(result.xp)
  const final = !past && g.day === seasonDays
  const currentLevel = levelFor(g)
  const text = ['Questline · Season ' + result.number, result.rank + ' · ' + formatXP(result.xp) + ' XP',
    'Peak rank · ' + rank(result.peak), result.tasks + ' quests · ' + result.bosses + ' bosses',
    result.gold + ' gold earned', 'Companion · ' + g.profile.catName].join('\n')
  function view(number: number) {
    select('Overview')
    ask(false)
    showRecap(number)
  }
  return <div className="season-hub">
    <section className="season-hero">
      <div className="season-eyebrow"><span>Season {String(result.number).padStart(2,'0')}</span>
        {past ? 'Final result' : final ? 'Final day' : 'Day ' + g.day + ' of ' + seasonDays}</div>
      <h1>{result.rank}</h1>
      <p><Zap /> {formatXP(result.xp)} season XP</p>
      <div className="season-emblem"><Crest xp={result.xp} size={146} /></div>
      {!past && <div className="season-goal">
        <Meter value={info.progress} />
        <div className="row">
          <span>{info.next ? formatXP(info.remaining) + ' XP to ' + info.next.name : 'Highest rank reached'}</span>
          <code>{info.next ? formatXP(info.next.floor) + ' XP' : 'Apex'}</code>
        </div>
      </div>}
      {past && <span>Finished {dateLabel(past.ended)}</span>}
    </section>
    <div className="season-main">
      <div className="ql-segments" role="group" aria-label="Season views">
        {['Overview','Ranks','History'].map((label) => <button key={label} aria-pressed={tab === label}
          onClick={() => { select(label); ask(false) }}>{label}</button>)}
      </div>
      {tab === 'Ranks' ? <RankLadder xp={result.xp} /> : tab === 'History' ? (
        <div className="season-history">
          {[summary(g), ...g.seasonHistory].map((item) =>
            <button className="result-row" key={item.number} onClick={() => view(item.number)}>
              <Crest xp={item.xp} size={46} />
              <span><small>Season {item.number} · {item.number === g.seasonNumber ? 'Current' : dateLabel(item.ended)}</small>
                <b>{item.rank}</b></span><code>{formatXP(item.xp)} XP</code><ChevronRight />
            </button>)}
          {!g.seasonHistory.length && <p>Finished seasons will appear here and in your trophy case.</p>}
        </div>
      ) : <>
        <Scorecard result={result} />
        {!past && <>
          <div className="season-level">
            <div className="row"><b>Level {currentLevel}</b><span><Flame />{g.streak} day streak</span></div>
            <Meter value={levelProgress(g)} />
            <div className="row"><span>{formatXP(g.lifetimeXp)} lifetime XP</span><span>{levelSize - g.lifetimeXp % levelSize} XP to level {currentLevel + 1}</span></div>
          </div>
          {!final && <button className="season-today" onClick={() => set({ page: 'Quests', dialog: '', selected: '' })}>
            <span><Coins /><span><b>{g.daily} / {goalFor(g)} daily XP</b>
              <span>{g.profile.claimedDay === g.lastDay ? goalPayout(g)+' gold collected' : 'Earn '+goalPayout(g)+' gold'} · {dailyCap - g.daily} XP left to cap</span></span></span>
            <ChevronRight />
          </button>}
        </>}
        {final && <div className="season-final">
          <b>{confirm ? 'Start season '+(g.seasonNumber+1)+' now?' : 'Your final day'}</b>
          <p>{confirm ? 'Your rank returns to Bronze III. Your level, gold, streak, quests and today’s XP cap carry over.'
          : 'Your rank enters the trophy case at midnight. Keep playing until then or start your next season now.'}</p>
          {storageWarning && <p role="alert">Resolve the save warning before starting a new season.</p>}
          <div className="row">
            <button onClick={() => confirm ? ask(false) : set({ dialog: '' })}>{confirm ? 'Cancel' : 'Keep playing'}</button>
            <button className="black" disabled={!!storageWarning} onClick={() => confirm ? startSeason(result.number) : ask(true)}>
              {confirm ? 'Confirm new season' : 'Start new season'}</button>
          </div>
        </div>}
        {past && <button className="outline-btn" onClick={() => view(g.seasonNumber)}>View season {g.seasonNumber} <ChevronRight /></button>}
        {!confirm && <div className="season-actions">
          <span>{past ? 'Saved in your trophy case' : 'Ends '+dateLabel(result.ended)}</span>
          <Copy key={result.number} text={text} label="Copy recap" />
        </div>}
      </>}
    </div>
  </div>
}
