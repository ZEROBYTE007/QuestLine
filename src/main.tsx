import {PdfImport} from './pdf/Preview'
import { useAppearance } from './useAppearance'
import {Create,Hub,Arena} from './V5'

import {ConfirmEdit} from './store/history'
import { createRoot } from 'react-dom/client'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'motion/react'
import { X, SlidersHorizontal, PanelLeft, PanelRight } from 'lucide-react'
import { active, useGame, flushSave } from './store/useGameStore'
import { CatAvatar } from './components/cat/CatAvatar'
import { TopHud } from './components/hud/TopHud'
import { RoadmapCanvas as Studio } from './components/roadmap/RoadmapCanvas'
import { RoadmapCanvas } from './components/map/RoadmapCanvas'
import { ActivityCenter } from './online/ActivityCenter'
import { HomeProvider } from './online/Home'
import { RaceArena, FriendVisit } from './online/RaceView'
import { Community } from './components/social/Community'
import { Connect } from './online/Connect'
import { SocialView } from './components/social/SocialView'
import { SquadPanel } from './components/squad/SquadPanel'
import { NodeInspector } from './components/roadmap/NodeInspector'

import { ProfileView } from './components/profile/ProfileView'

import { BossProofModal } from './components/modals/BossProofModal'

import { SeasonMonitor, SeasonRecapModal } from './components/modals/SeasonRecapModal'
import { build } from './data/mockData'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import '@xyflow/react/dist/style.css'
import './index.css'
import './pdf/preview.css'
import './components/layout/nav.css'
import './components/social/social.css'
import './components/social/online.css'
import './components/social/share.css'
import './components/map/map.css'
import './history.css'
import './v5.css'
import './lobby.css'
import './components/profile/profile.css'
import './components/cat/companion.css'
import './theme.css'
import './online/center.css'
import './recovery.css'
import './components/onboarding/onboarding.css'
import { Welcome } from './components/onboarding/Welcome'
import { Guide } from './components/onboarding/Guide'
import { ErrorBoundary, SaveNotice } from './components/Recovery'
import {FindShortcut,FindRoadmap,Manage,EmptyMap} from './productivity/Maps'
import {Daily} from './productivity/Daily'
import {Today,Reopen,UndoTask} from './productivity/Today'
import {FocusMonitor,Focus} from './productivity/Focus'
import {live} from './productivity/tasks'
import './productivity/style.css'
import './components/profile/season.css'
import './components/roadmap/studio.css'
import './productivity/daily.css'
import './online/friends.css'
import './online/race.css'
import { installNavigation } from './navigation'
const race = new URLSearchParams(location.search).get('race')?.slice(0, 70)
if (race) {
  const { game: g, save } = useGame.getState()
  const index = g.maps.findIndex((m) => live(m)&&m.title === race)
  if (g.demo && !useGame.getState().setup) save(
    index < 0
      ? { active: g.maps.length, maps: [...g.maps, build(race)] }
      : { active: index },
  )
  const url = new URL(location.href)
  url.searchParams.delete('race')
  history.replaceState(null, '', url.href)
}
const stopNavigation = installNavigation()
import {tasks} from './components/map/tasks'
function Demo() {
  const { game: g, save, finish, friend, set, notify } = useGame()
  const [show, S] = useState(false)
  return (
    <div className="demo box">
      {show && (
        <>
          <small>Idle · {g.idleDays} days</small>
          <button onClick={() => save({ idleDays: g.idleDays + 5 })}>
            +5 Idle Days
          </button>
          <button
            onClick={() => {
              const m = active(g)
              const n=m.nodes.filter(n=>n.kind==='Phase').flatMap(p=>tasks(m,p)).find(q=>!q.done)??m.nodes.find(n=>n.kind==='Boss'&&!n.done)
              if (n)
                finish(
                  n.id,
                  (n.kind === 'Boss' || n.challenge)
                    ? {
                        title: n.title,
                        name: 'You',
                        detail: 'Demo proof',
                        respect: 0,
                      }
                    : undefined,
                )
              else notify('Questline complete!')
            }}
          >
            Complete Next Node
          </button>
          <button onClick={friend}>Simulate Friend Move</button>
          {g.day < 90 && <button onClick={() => { save({ day: 90 }); S(false) }}>Jump to day 90</button>}
          <button onClick={() => set({ dialog: 'reset' })}>
            Reset Demo State
          </button>
        </>
      )}
      <button aria-expanded={show} onClick={() => S(!show)}>
        <SlidersHorizontal />
        Demo Controls
      </button>
    </div>
  )
}
function Modal() {
  const { dialog: d, set, reset, game } = useGame(),
    ref = useRef<HTMLDialogElement>(null)
  const close = () => set({ dialog: '', pendingTask:undefined,focusTarget:undefined })
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      aria-label={d === 'recap' ? 'Season recap' : d}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <article>
        <button className="close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {d === 'architect' ? (
          <Create />
        ) : ['pick','byID','capacity','lobby','lobbyMenu','group','options','watch','mode','privacy','friends','player','expand','join','discover','leave','transfer','block','remove','report','invite'].includes(d)?(game.demo || ['options','watch'].includes(d) ? <Hub/> : <Connect profile={game.profile}/>):d==='import'?<Create/>:d === 'proof' ? (
          <BossProofModal />
        ) : d === 'recap' ? (
          <SeasonRecapModal />
        ) : d === 'exit-demo' ? (
          <>
            <h1>Exit the demo?</h1>
            <p>Your demo will be saved separately. Continue with your personal Questline or create your first one.</p>
            <button className="black" onClick={() => useGame.getState().switchMode(false)}>Exit demo</button>
            <button onClick={close}>Keep exploring</button>
          </>
        ) : d === 'reset' ? (
          <>
            <h1>Reset demo state?</h1>
            <p>This resets the demo maps, proofs and progress. Your personal profile will stay unchanged.</p>
            <button className="black" onClick={reset}>
              Reset demo
            </button>
          </>
        ) : d === 'menu' ? (
          (['Studio', 'Social'] as const).map((page) => (
            <button
              key={page}
              onClick={() => set({ page, dialog: '', selected: '' })}
            >
              {page}
            </button>
          ))
        ) : d==='manage'?<Manage/>:d==='find'?<FindRoadmap/>:d==='reopen'?<Reopen/>:<Focus/>}
      </article>
    </dialog>
  )
}
function App() {
  const { game, page, dialog, toast, selected, set,qRequest, setup } = useGame(),
    [left, L] = useState(true),
    [right, R] = useState(true),
    [expandedPhase, setExpandedPhase] = useState('')
  const prefs = game.profile
  const { theme, accent } = useAppearance(prefs)
  useLayoutEffect(() => {
    const data = document.documentElement.dataset
    data.theme = theme
    data.accent = accent
    data.motion = prefs.animations ? 'on' : 'off'
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper)
  }, [theme, accent, prefs.animations])
  if(dialog==='pdf')return <ErrorBoundary area="PDF import">{!setup && <div className="pdf-nav" inert><TopHud /></div>}<PdfImport/></ErrorBoundary>
  if(setup)return <Welcome/>
  const map = page === 'Map' || page === 'Studio'
  return (
    <MotionConfig reducedMotion={prefs.animations ? 'user' : 'always'}>
      <TopHud />
      <ErrorBoundary area={page} key={page}>
      {map&&!live(active(game))?<main><EmptyMap/></main>:page==='Studio' ? <Studio key={active(game).id}/> : map ? (
        <main className={page==='Map'?'journey':''}>
          {page==='Map'&&active(game).nodes.some(n=>n.kind!=='Quest')?<RoadmapCanvas key={active(game).id} onPhaseChange={setExpandedPhase}/>:<Studio/>}
          <button
            className="collapse-btn left"
            aria-label="Toggle left panel"
            onClick={() => L(!left)}
          >
            <PanelLeft />
          </button>
          <button
            className="collapse-btn right"
            aria-label="Toggle quests"
            onClick={() => {
              if (selected) set({ selected: '' })
              else R(!right)
            }}
          >
            <PanelRight />
          </button>
          {left && <SquadPanel />}
          {(right || selected) && <NodeInspector phaseId={expandedPhase} />}
          {selected && (
            <button
              aria-label="Dismiss inspector"
              className="scrim"
              onClick={() => set({ selected: '' })}
            />
          )}
          {game.demo && <Demo />}
        </main>
      ) : page === 'Daily'?<Daily/>:page === 'Quests'?<Today/>:page === 'Arena' ? (
        game.demo ? <Arena /> : <RaceArena/>
      ) : page === 'Profile' ? (
        <ProfileView />
      ) : page === 'Social' ? (
        game.demo ? <SocialView /> : <Community/>
      ) : (
        <div className="view">
          {page === 'Squad' ? <SquadPanel /> : <NodeInspector />}
        </div>
      )}
      </ErrorBoundary>
      {!prefs.tourDone && live(active(game)) && page==='Map' && !dialog && !qRequest && <Guide/>}
      {dialog && <Modal key={dialog+useGame.getState().player}/>}{qRequest&&<ConfirmEdit request={qRequest}/>}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            role="status"
            className="toast"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
          >
            <span>{toast}</span><UndoTask/>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  )
}
const root = createRoot(document.getElementById('root')!)
root.render(
  <ErrorBoundary>
    <HomeProvider>
      <App />
      <FriendVisit/>
      <ActivityCenter/>
    </HomeProvider>
    <SaveNotice />
    <FindShortcut />
    <FocusMonitor />
    <SeasonMonitor />
  </ErrorBoundary>,
)

// Vite can re-evaluate this entry point without replacing the document.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    flushSave()
    stopNavigation()
    root.unmount()
  })
}
