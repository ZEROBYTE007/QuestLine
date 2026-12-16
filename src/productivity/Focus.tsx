import { useEffect, useState } from 'react'
import { Timer, Pause, Play, Volume2, VolumeX, ArrowUpRight } from 'lucide-react'
import { useGame } from '../store/useGameStore'
import { clock, left, settle, startClock, toggleClock, duration, type Target } from './time'
import { todayRows, openOnMap } from './tasks'
import { Choice } from './Choice'
import { CatAvatar } from '../components/cat/CatAvatar'

let audio: AudioContext | undefined
function enable() {
  try {
    if (window.AudioContext) {
      audio ??= new AudioContext()
      void audio.resume().catch(() => {})
    }
  } catch {}
}
function ring() {
  if (!audio) return
  const ctx = audio
  for (const [i, hz] of [660, 880].entries()) {
    const gain = ctx.createGain(),
      o = ctx.createOscillator(),
      at = ctx.currentTime + i * 0.22
    o.frequency.value = hz
    o.connect(gain).connect(ctx.destination)
    gain.gain.setValueAtTime(0.08, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.55)
    o.start(at)
    o.stop(at + 0.55)
  }
}
function finishSession() {
  const s = useGame.getState()
  if (s.setup || s.storageWarning) return
  const next = settle(s.game)
  if (next === s.game) return
  s.set({ game: next })
  if (useGame.getState().storageWarning) return
  if (next.profile.sounds) ring()
  s.notify('Focus complete · ' + duration((s.game.focus?.total ?? 0) / 1000) + ' recorded')
}
export function FocusMonitor() {
  const end = useGame((s) => s.game.focus?.end)
  const warning = useGame((s) => s.storageWarning)
  const sounds = useGame((s) => s.game.profile.sounds)
  useEffect(() => {
    if (!end || warning) return
    let t: ReturnType<typeof setTimeout>
    const check = () => {
      clearTimeout(t)
      if (end > Date.now()) {
        t = setTimeout(check, Math.min(2147483647, end - Date.now()))
        return
      }
      if (navigator.locks)
        void navigator.locks.request('questline-focus', finishSession).catch(() => finishSession())
      else finishSession()
    }
    check()
    document.addEventListener('visibilitychange', check)
    if (sounds) document.addEventListener('pointerdown', enable, { once: true })
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', check)
      document.removeEventListener('pointerdown', enable)
    }
  }, [end, sounds, warning])
  return null
}
function Countdown() {
  const session = useGame((s) => s.game.focus),
    [, tick] = useState(0)
  useEffect(() => {
    if (!session?.end) return
    const id = setInterval(() => tick((x) => x + 1), 500)
    return () => clearInterval(id)
  }, [session?.end])
  return session ? <code>{clock(left(session))}</code> : null
}
export function MiniClock() {
  const session = useGame((s) => s.game.focus)
  if (!session) return null
  return (
    <button
      title={session.label || 'Focus session'}
      aria-label="View focus timer"
      className="mini-clock"
      onClick={() => useGame.getState().set({ dialog: 'focus' })}
    >
      {session.end ? <Timer size={15} /> : <Pause size={14} />}
      <Countdown />
    </button>
  )
}
export function Focus() {
  const { game: g, save, set, updateProfile, focusTarget } = useGame(),
    s = g.focus
  const [minutes, M] = useState('25'),
    [target, T] = useState<Target | undefined>(focusTarget),
    [confirm, C] = useState(false),
    [watching, watch] = useState(s?.id)
  useEffect(() => {
    if (s) watch(s.id)
  }, [s?.id])
  const completed = !s && watching && g.focusLog?.find((item) => item.id === watching)
  const linked = s ? s.target : target
  const list = todayRows(g).filter((r) => !r.task.done || (s && r.map.id === linked?.mapId && r.task.id === linked.id))
  const index = list.findIndex((r) => r.map.id === linked?.mapId && r.task.id === linked?.id)
  const row = list[index]
  const total = (g.focusLog ?? []).reduce((a, v) => a + v.seconds, 0)
  const sound = g.profile.sounds
  function linkQuest(i: number) {
    const item = list[i]
    const ref = item ? { mapId: item.map.id, id: item.task.id } : undefined
    if (!s) return T(ref)
    if (s.end && s.end <= Date.now()) return finishSession()
    save({ focus: { ...s, target: ref, label: item ? item.task.title + ' · ' + item.map.title : undefined } })
  }
  function run() {
    if (sound) enable()
    if (s) {
      if (s.end && s.end <= Date.now()) finishSession()
      else save({ focus: toggleClock(s) })
      return
    }
    save({
      focus: startClock(
        +minutes,
        row ? target : undefined,
        row ? row.task.title + ' · ' + row.map.title : undefined,
      ),
    })
    set({ focusTarget: undefined, dialog: '' })
  }
  if (completed) return (
    <div className="ql-focus">
      <CatAvatar mine days={g.idleDays} size={66} />
      <h2>Focus complete</h2>
      <p>{duration(completed.seconds)} recorded{completed.label && ' · ' + completed.label}</p>
      <button className="black" onClick={() => set({ dialog: '', focusTarget: undefined })}>Done</button>
      <button onClick={() => { watch(undefined); C(false) }}>Start another session</button>
    </div>
  )
  return (
    <div className="ql-focus">
      <CatAvatar mine days={g.idleDays} size={66} />
      <small>{s ? (s.end ? 'Focusing' : 'Paused') : 'Focus session'}</small>
      <h1>{s ? <Countdown /> : clock((+minutes || 0) * 60000)}</h1>
      {!s && (
        <>
          <div className="ql-segments">
            {[15, 25, 45, 60].map((n) => (
              <button key={n} aria-pressed={+minutes === n} onClick={() => M(String(n))}>
                {n} min
              </button>
            ))}
          </div>
          <label>
            Minutes
            <input type="number" min="1" max="180" value={minutes} onChange={(e) => M(e.target.value)} />
          </label>
        </>
      )}
      <label>
        Link a quest
        <Choice value={index} aria-label="Link a quest" onChange={(e) => linkQuest(+e.target.value)}>
          <option value="-1">No linked quest</option>
          {list.map(({ task, map }, i) => (
            <option key={map.id + '/' + task.id} value={i} data-detail={map.title}>
              {task.title}
            </option>
          ))}
        </Choice>
      </label>
      {s && row && <button className="focus-map" onClick={() => openOnMap(row.map, row.task)}>
        <span>{row.map.title}</span><ArrowUpRight size={16} />
      </button>}
      <button
        className="sound-btn"
        aria-pressed={sound}
        onClick={() => {
          if (!sound) enable()
          updateProfile({ sounds: !sound })
        }}
      >
        {sound ? <Volume2 /> : <VolumeX />}Sounds {sound ? 'on' : 'off'}
      </button>
      {confirm && s ? (
        <>
          <p>Discard this unfinished session?</p>
          <div className="row">
            <button onClick={() => C(false)}>Keep session</button>
            <button
              className="outline-btn"
              onClick={() => {
                save({ focus: undefined })
                C(false)
              }}
            >
              Discard
            </button>
          </div>
        </>
      ) : (
        <>
          <button
            className="black"
            disabled={!s && (!Number.isInteger(+minutes) || +minutes < 1 || +minutes > 180)}
            onClick={run}
          >
            {s?.end ? <Pause /> : <Play />}
            {s ? (s.end ? 'Pause' : 'Resume') : 'Start focus'}
          </button>
          {s && (
            <div className="row">
              <button onClick={() => C(true)}>Reset</button>
              <button onClick={() => set({ dialog: '' })}>Minimize</button>
            </div>
          )}
        </>
      )}
      <p>
        All-time focus · {duration(total)}
        <br />
        Finish quests to earn XP.
      </p>
    </div>
  )
}
