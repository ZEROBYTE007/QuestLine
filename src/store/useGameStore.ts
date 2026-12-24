import type {Target} from '../productivity/time'
import {removeUnusedImages} from './images'
import {sync,canEdit} from '../world'
import {studioChange,studioPatch} from './history'
import {toggleTask} from './progress'
import { create } from 'zustand'
import { freshGame, loadGame, personalGame } from './migration'
import { blockedMessage, conflictMessage, gameWriter } from './persistence'
import { day } from '../data/mockData'
import type { Game, Page, Proof, Roadmap, SkillNode } from '../types/game'
import { awardProfile, type Profile } from './profile'
import { rollToDay, startNextSeason, dueRecap } from './season'
export { rank, multiplier } from './season'
interface Store {
  center?: 'Notifications' | 'Weekly report' | 'Cloud save'
  reportStart?:number
  dailyBacklog?: string
  newChallenge?: boolean
  setup?: 'welcome' | 'identity' | 'style' | 'journey'
  switchMode: (demo: boolean) => void
  addJourney: (map: Roadmap, squad: Game['squad']) => void
  storageWarning: string
  saving?:boolean
  pendingTask?:Target
  undoTask?:Target
  focusTarget?:Target
  searchHit?:{mapId:string;id:string;key:number}
  searchMatches?:string[]
  recovery?: string
  pdfFile?:File|null
  typingFrom?: string
  profileTab?: 'Overview' | 'Friends' | 'Inbox' | 'Notes' | 'Cat Studio'
  updateProfile: (change: Partial<Profile>) => void
  arenaTab?:string;player?:string;chatOpen?:number;
  qRequest?:{kind:string;id:string;map:string}|null
  game: Game
  page: Page
  dialog: string
  selected: string
  toast: string
  wiggle: string
  jump?: { who: string; from: string; to: string; key: number }
  set: (s: Partial<Store>) => void
  save: (s: Partial<Game>) => void
  map: (s: Partial<Roadmap>) => void
  patch: (id: string, s: Partial<SkillNode>) => void
  notify: (text: string, undoTask?:Target) => void
  finish: (id: string, proof?: Proof,step?:number,mapId?:string) => void
  friend: () => void
  reset: () => void
  roll: () => void
  recapSeason?: number
  showRecap: (number?: number) => void
  startSeason: (expected: number) => void
}
const sessionKey = 'questline.active-mode'
function inDemo() {
  try { return sessionStorage.getItem(sessionKey) === 'demo' }
  catch { return false }
}
const loaded = loadGame(() => localStorage, inDemo())
let timer: number
export const useGame = create<Store>((raw, get) => {
 const set=(s:Partial<Store>)=>{
   const current=get()
   // Only an intentional selection on the map changes the saved place.
   if(s.selected && !s.game && !s.dialog && current.page==='Map' && !current.setup && !current.game.demo){
     const map=current.game.maps[current.game.active]
     const resume={page:'Map' as const,mapId:map.id,task:s.selected}
     return raw({...s,game:{...current.game,resume}})
   }
   raw(s.game?{...s,game:sync(current?.game,s.game)}:s)
 }
 return ({
  game: loaded.game,
  setup: loaded.welcome ? 'welcome' : undefined,
  addJourney: (map, squad) => {
    const { game, setup } = get()
    if (setup) {
      raw({ game: personalGame(game.profile, map), setup: undefined, page: 'Map', dialog: '', selected: '' })
      return
    }
    if(game.maps.length===1&&game.maps[0].vacant){
      get().save({maps:[map],active:0,teams:{[map.id]:squad}} as Partial<Game>);return
    }
    const teams = (game as Game & { teams?: Record<string, Game['squad']> }).teams
    get().save({ maps: [...game.maps, map], active: game.maps.length, teams: { ...teams, [map.id]: squad } } as Partial<Game>)
  },
  switchMode: (demo) => {
    if (demo === !!get().game.demo) return
    writer.flush()
    if (get().storageWarning && !get().setup) return get().notify('Export your progress before switching. Saving is paused.')
    const target = loadGame(() => localStorage, demo)
    connectWriter(target)
    try { sessionStorage.setItem(sessionKey, demo ? 'demo' : 'personal') } catch { /* In-memory mode is still available. */ }
    clearTimeout(timer)
    raw({
      game: target.welcome ? target.game : awardProfile(rollToDay(target.game, day())), setup: target.welcome ? 'welcome' : undefined,
      storageWarning: target.blocked ? blockedMessage : '', recovery: target.recovery,
      page: 'Map', profileTab: 'Overview', center:undefined, dailyBacklog:undefined, selected: '', dialog: '', toast: '', pdfFile: null,
      pendingTask:undefined,undoTask:undefined,focusTarget:undefined,searchHit:undefined,searchMatches:undefined,saving:false,qRequest: null, typingFrom: undefined, player: undefined, chatOpen: undefined, arenaTab: undefined, jump: undefined,
    })
    get().roll()
    writer.flush()
  },
  storageWarning: loaded.blocked ? blockedMessage : '',
  recovery: loaded.recovery,
  page: 'Map',
  dialog: '',
  selected: '',
  toast: '',
  wiggle: '',
  set,
  updateProfile: change => {
    const { game, setup } = get()
    const updated = { ...game, profile: { ...game.profile, ...change } }
    set({ game: !setup && change.goal !== undefined ? awardProfile(updated) : updated })
  },
  save: (s) => {
    const next={...get().game,...s}
    if(next.maps.length>1&&next.maps.some(m=>m.vacant)){
     const current=next.maps[next.active]
     next.maps=next.maps.filter(m=>!m.vacant)
     next.active=Math.max(0,next.maps.indexOf(current))
    }
    set({game:next})
  },
  map: (s) => {if(canEdit(get().game))studioChange(s,undefined)}, patch: (id,data)=>{if(get().page!=='Studio'||canEdit(get().game))studioPatch(id,data)},
  notify: (text,undoTask) => {
    clearTimeout(timer)
    set({ toast: text,undoTask })
    timer = window.setTimeout(() => set({ toast: '',undoTask:undefined }), undoTask?6500:3100)
  },
  roll: () => {
    const g = get().game
    const next = rollToDay(g, day())
    if (next !== g) set({ game: next, undoTask: undefined })
  },
  showRecap: (number) => {
    const { game, setup } = get()
    if (setup) return
    const pending = dueRecap(game)
    const target = number ?? game.seasonNumber
    if (target !== game.seasonNumber && !game.seasonHistory.some((item) => item.number === target)) return
    set({
      dialog: 'recap', recapSeason: target,
      ...(pending === target ? { game: { ...game, recapSeenThrough: target } } : {}),
    })
  },
  startSeason: (expected) => {
    get().roll()
    const { game, setup, storageWarning } = get()
    if (setup || storageWarning) return
    const next = startNextSeason(game, expected)
    if (next === game) return
    set({ game: next, dialog: '', recapSeason: undefined, undoTask: undefined })
    get().notify('Season ' + next.seasonNumber + ' started · Level and gold kept')
  },
  finish: (id,proof,step,mapId)=>{
 const g=get().game
 const m=mapId?g.maps.find(v=>v.id===mapId):g.maps[g.active]
 if(!m||m.archivedAt||m.vacant)return
 if(m.paused||m.start&&new Date(m.start+'T00:00:00')>new Date())return get().notify(m.paused?'Resume this Questline in map settings':'Starts '+m.start)
 const before = get().game.xp
 toggleTask(get,set,id,proof,step,mapId)
 if (get().game.xp > before && get().game.profile.sounds && window.AudioContext) {
   const audio = new AudioContext()
   const note = audio.createOscillator()
   const gain = audio.createGain()
   note.connect(gain).connect(audio.destination)
   gain.gain.setValueAtTime(.07,audio.currentTime)
   gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.3)
   note.frequency.value=660
   note.onended=()=>void audio.close()
   note.start()
   note.stop(audio.currentTime+.3)
 }
 },
  friend: () => {
    const { game: g, save, notify } = get(),
      m = g.maps[g.active],
      chapters=m.nodes.filter(n=>n.kind!=="Quest"),list = g.squad.members
    const i = list.findIndex(
      (a) => a.spot < m.nodes.filter(n=>n.kind!=='Quest').length - 1 && a.idleDays < 21,
    )
    if (i < 0) return notify('Your squad reached the finish.')
    const a = list[i],
      next = a.spot + 1
    save({
      social: {
        ...g.social!,
        activity: {
          name: a.name,
          title: chapters[next].title,
          time: Date.now(),
        },
      },
      squad: {
        ...g.squad,
        members: list.map((p, j) =>
          i === j ? { ...p, spot: next, idleDays: 0, xp: p.xp + 75 } : p,
        ),
      },
    })
    set({
      jump: {
        who: a.name,
        from: chapters[a.spot].id,
        to: chapters[next].id,
        key: performance.now(),
      },
    })
    notify(`${a.name} advanced · +75 XP`)
  },
  reset: () => {
    writer.flush()
    const demo = !!get().game.demo
    const prior=writer.serialized()
    if (!demo && !writer.resetPersonal()) return get().notify('Could not reset the save. Reload and try again.')
    void removeUnusedImages(get().game,prior)
    const reset = demo ? awardProfile({ ...freshGame(true), demo }) : freshGame()
    raw({
      game: reset, center:undefined, dailyBacklog:undefined, setup: demo ? undefined : 'welcome',
      recovery: undefined,
      pdfFile: null,
      pendingTask:undefined,undoTask:undefined,focusTarget:undefined,searchHit:undefined,searchMatches:undefined,saving:false,qRequest: null,
      profileTab: 'Overview',
      typingFrom: undefined,
      selected: '',
      dialog: '',
      jump: undefined,
      page: 'Map',
      toast: '',
    })
    writer.flush()
  },
})})
let writer: ReturnType<typeof gameWriter>
let detach: (() => void) | undefined
function connectWriter(session: ReturnType<typeof loadGame>) {
  writer?.retire()
  detach?.()
  const next = gameWriter(session, storageWarning => {
    if (next === writer && (storageWarning !== useGame.getState().storageWarning||useGame.getState().saving)) useGame.setState({storageWarning,saving:false})
  })
  writer = next
  if (typeof document !== 'undefined') detach = writer.attach()
}
let applyingExternal=false
connectWriter(loaded)
export const flushSave = () => writer.flush()
useGame.subscribe((state, old) => {
  if (applyingExternal||state.setup || state.game === old.game) return
  if (!state.saving) useGame.setState({saving:true})
  if (old.setup || state.game.demo !== old.game.demo) return writer.schedule(state.game, true)
  const imported = state.game.maps.length > old.game.maps.length
  if (imported) writer.flush()
  writer.schedule(state.game, imported||state.game.focus!==old.game.focus||
    state.game.seasonNumber!==old.game.seasonNumber||state.game.recapSeenThrough!==old.game.recapSeenThrough)
})
useGame.getState().roll()
const boot = useGame.getState()
if (!boot.setup) {
 const awarded=awardProfile(boot.game)
 if (awarded!==boot.game||loaded.original===null||loaded.recovery||loaded.original!==JSON.stringify(boot.game))
  boot.set({game:{...awarded}})
}
window.setInterval(() => useGame.getState().roll(), 30000)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') useGame.getState().roll()
})
export const active = (g: Game) => g.maps[g.active]

export function restoreGame(game:Game,expected:Game,cloud=false){
 const s=useGame.getState()
 if(s.game!==expected||!!game.demo!==!!s.game.demo)throw Error('This profile changed. Review your backup again.')
 const prior=writer.serialized()
 writer.replace(game)
 applyingExternal=true
 try{
  clearTimeout(timer)
  useGame.setState({game,setup:undefined,page:'Map',selected:'',profileTab:'Overview',dialog:'',toast:'',storageWarning:'',saving:false,recovery:undefined,undoTask:undefined,pendingTask:undefined,searchHit:undefined,searchMatches:undefined,jump:undefined,qRequest:null,focusTarget:undefined})
 }finally{applyingExternal=false}
 void removeUnusedImages(expected,prior)
 useGame.getState().roll()
 useGame.getState().notify(cloud ? 'Cloud save loaded' : 'Backup restored')
}

// A clean tab follows the current profile. Never discard a pending edit or replace a recovery session.
if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('storage',e=>{
 if(e.key!==writer.key||e.newValue===writer.serialized())return
 const s=useGame.getState()
 const conflict=()=>useGame.setState({storageWarning:conflictMessage,saving:false})
 try{if(e.newValue!==localStorage.getItem(writer.key))return}catch{return conflict()}
 if(writer.busy()&&e.newValue&&JSON.stringify(s.game)===e.newValue){writer.flush();return}
 if(writer.busy()||s.storageWarning||!e.newValue||s.recovery||s.setup&&s.setup!=='welcome')return conflict()
 const remote=loadGame(()=>localStorage,!!s.game.demo)
 if(remote.blocked||remote.recovery||remote.original!==e.newValue)return conflict()
 const next=remote.game
 const same=active(next).id===active(s.game).id
 if(s.dialog&&s.dialog!=='focus'&&(!same||remote.welcome))return conflict()
 connectWriter(remote)
 applyingExternal=true
 try{
  useGame.setState({game:next,setup:remote.welcome?'welcome':undefined,saving:false,
   ...(same&&!remote.welcome?{}:{selected:'',dialog:'',jump:undefined,qRequest:null,searchHit:undefined,searchMatches:undefined}),
   undoTask:undefined,toast:''})
 }finally{applyingExternal=false}
})
