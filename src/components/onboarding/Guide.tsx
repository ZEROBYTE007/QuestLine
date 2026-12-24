import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { active, useGame } from '../../store/useGameStore'
import { CatAvatar } from '../cat/CatAvatar'

const stops = [
  ['Explore your map', 'Each phase groups related tasks. Select a phase to see what to work on next.', '.chapter.current .phase-face'],
  ['Finish a quest', 'Tick a task to earn XP. Boss challenges ask for a link, an image or a short reflection.', '.inspector .task .tick, .map-mobile[title*=quests]'],
  ['Build a streak', 'Earn XP on consecutive days to grow your streak. Reach your daily goal to collect 50 gold for your cat.', '.hud'],
  ['Start another journey', 'Use New Questline to add another goal, import a PDF or try a template. You can edit your map in Studio.', 'header .actions .black'],
]

export function Guide() {
  const { game, updateProfile } = useGame()
  const { profile } = game
  const [step, advance] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const empty = !active(game).nodes.some(n => n.kind === 'Quest' || n.kind === 'Boss')
  const [title, text, selector] = step === 1 && empty
    ? ['Add your first quest', 'Open Studio, choose + Quest and connect your task to a phase. Return to the map to complete it for XP.', 'nav button[title="Edit your roadmap"]']
    : stops[step]
  const last = step === stops.length - 1
  function finish() { updateProfile({tourDone:true}) }
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    let target: Element | undefined
    function highlight() {
      const visible = (el: Element) => el.getClientRects().length > 0
      const next = Array.from(document.querySelectorAll(selector)).find(visible)
        ?? (step === 0 ? document.querySelector('.chapter .phase-face') : undefined)
      target?.classList.remove('guide-highlight')
      target = next ?? undefined
      target?.classList.add('guide-highlight')
      if (dialog.current && step === 0) {
        dialog.current.dataset.above = String(!!target && target.getBoundingClientRect().top > innerHeight * .55)
      }
    }
    // React Flow mounts phase nodes after the first render.
    const frame = requestAnimationFrame(highlight)
    const observer = new MutationObserver(highlight)
    const map = document.querySelector('main')
    if (map) observer.observe(map, {childList:true, subtree:true})
    window.addEventListener('resize', highlight)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', highlight)
      target?.classList.remove('guide-highlight')
    }
  }, [selector,step])
  return <dialog className="tour-card" data-step={step} ref={dialog} onCancel={finish} aria-labelledby="tour-heading">
    <article>
      <div className="row"><CatAvatar mine size={66}/><small>{profile.catName} · {step+1} / {stops.length}</small></div>
      <div aria-live="polite"><h2 id="tour-heading">{title}</h2><p>{text}</p></div>
      <div className="row"><button onClick={finish}>Skip tour</button>
        <button className="black" onClick={() => last ? finish() : advance(step+1)}>
          {last ? <>Start exploring <Check/></> : <>Next <ArrowRight/></>}
        </button>
      </div>
    </article>
  </dialog>
}

const entries = [
  ['Questline', 'A roadmap for one goal. Each phase contains quests and smaller checklist steps.'],
  ['Boss & proof', 'A milestone you finish by attaching a link, image or two lines of takeaways.'],
  ['XP, level & rank', 'Earn a level every 500 lifetime XP. Season XP moves you from Bronze III toward Apex. Select your rank to see every step.'],
  ['Seasons', 'Each season lasts 90 days. Your closing rank goes into your trophy case. Your level, streak, roadmaps, cat and gold carry over.'],
  ['Daily challenges', 'Open Daily for your 30-day checklist. Missed tasks move to Backlog. Select Daily XP to see all your challenges and map quests together in Today.'],
  ['Daily XP', 'You can earn up to 500 XP per day. Undo a quest today to reverse its XP. Reopen older quests for practice without changing earned XP.'],
  ['Streak', 'Earn XP on consecutive days. A seven-day streak increases quest XP by 25%.'],
  ['Gold', 'Reaching your daily goal earns 50 gold once per day. Every seventh goal adds 100 gold, even if you missed a day. Cat Studio shows prices, purchases and earnings.'],
  ['Studio & Arena', 'Edit your roadmap in Studio. See rankings and compare progress in Arena.'],
  ['Continue your work', 'Open Profile to jump to your next task or focus session. Open the bell to review invitations, milestones and this week’s progress.'],
  ['Cloud save', 'Sign in and enable cloud save from Profile. On another device, sign in to the same account and choose Continue from cloud. Personal notes, proof files and active timers stay here.'],
  ['Private notes', 'In your personal game, open Profile → Notes to save ideas and review proofs. They stay in this browser.'],
  ['Invite friends', 'Open Social to sign in or sign up. In Profile, enter their @username or share a one-use link. The demo uses sample players.'],
]
export function Help({ close }: { close: () => void }) {
  const { set, updateProfile } = useGame()
  return <>
    <button className="black" onClick={() => {
      close()
      updateProfile({tourDone:false})
      set({page:'Map',selected:'',dialog:''})
    }}>Replay the tour</button>
    {entries.map(([name, body]) => <details key={name}><summary>{name}</summary><p>{body}</p></details>)}
  </>
}
