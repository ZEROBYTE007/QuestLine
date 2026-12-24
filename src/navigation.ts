import { nextStep } from './productivity/continuity'
import { useGame } from './store/useGameStore'
import type { Page } from './types/game'

type State = ReturnType<typeof useGame.getState>
const pages: Page[] = ['Map', 'Daily', 'Quests', 'Squad', 'Studio', 'Social', 'Arena', 'Profile']
const tabs = ['Overview', 'Friends', 'Inbox', 'Notes', 'Cat Studio'] as const
const slug = (name: string) => name.toLowerCase().replaceAll(' ', '-')

export function routeFor({ page, profileTab }: Pick<State, 'page' | 'profileTab'>) {
  const tab = page === 'Profile' && profileTab && profileTab !== 'Overview' ? '/' + slug(profileTab) : ''
  return '#/' + slug(page) + tab
}

export function decodeRoute(hash: string) {
  const [name, section] = hash.slice(2).split('/')
  const page = pages.find(p => slug(p) === name) ?? 'Map'
  const profileTab = tabs.find(tab => slug(tab) === section) ?? 'Overview'
  return page === 'Profile' ? { page, profileTab } : { page }
}

export function installNavigation() {
  const { history, location } = window
  let applying = false
  let closing = false
  function applyLocation() {
    const link = /^#(join|watch)=(.+)$/.exec(location.hash)
    applying = true
    try {
      if (link) {
        useGame.getState().set({ dialog: link[1], player: link[2] })
      } else {
        const { game } = useGame.getState()
        const s=useGame.getState()
        const step=!location.hash&&!s.setup&&!game.demo&&game.resume ? nextStep(game) : undefined
        const dailyOnly = !location.hash && game.maps[game.active].vacant && game.challenges?.length
        const daily=step?.page==='Daily'
        const mapIndex=step?.page==='Map'?game.maps.findIndex(m=>m.id===step.mapId):-1
        if(daily && game.activeChallenge!==step.challenge)s.save({activeChallenge:step.challenge})
        if(mapIndex>=0&&game.active!==mapIndex)s.save({active:mapIndex})
        s.set({ ...decodeRoute(daily||dailyOnly ? '#/daily' : location.hash), selected: '', dialog: '', qRequest: null,
          searchHit:step?.page==='Map'?{mapId:step.mapId,id:step.task,key:performance.now()}:undefined,
          dailyBacklog:daily&&step.backlog?step.challenge:undefined })
      }
      history.replaceState(null, '', routeFor(useGame.getState()))
    } finally {
      applying = false
    }
  }
  applyLocation()
  const unsubscribe = useGame.subscribe((state, previous) => {
    if (applying || routeFor(state) === routeFor(previous)) return
    const hash = routeFor(state)
    // A modal that opens a page should leave exactly one new history entry.
    if (history.state?.questlineDialog) history.replaceState(null, '', hash)
    else history.pushState(null, '', hash)
  })

  // Native dialogs are also used by local components outside the global modal store.
  // Only one temporary history entry is needed, even when dialogs are nested.
  const openDialog = () => document.querySelectorAll<HTMLDialogElement>('dialog[open]')
  function syncDialogs() {
    if (closing) return
    const active = openDialog().length > 0 || useGame.getState().dialog === 'pdf'
    if (active && !history.state?.questlineDialog) {
      history.pushState({ questlineDialog: true }, '', location.hash)
    } else if (!active && history.state?.questlineDialog) {
      closing = true
      history.back()
    }
  }
  const observer = new MutationObserver(syncDialogs)
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
  function onPop() {
    if (closing) {
      closing = false
      syncDialogs()
      return
    }
    const dialogs = openDialog()
    const top = dialogs[dialogs.length - 1]
    if (top) {
      top.dispatchEvent(new Event('cancel', { cancelable: true }))
    } else if (useGame.getState().dialog === 'pdf') {
      window.dispatchEvent(new Event('questline:close-pdf'))
    } else {
      applyLocation()
    }
  }
  function onHash() {
    if (location.hash !== routeFor(useGame.getState())) applyLocation()
  }
  window.addEventListener('popstate', onPop)
  window.addEventListener('hashchange', onHash)
  return () => {
    observer.disconnect()
    unsubscribe()
    window.removeEventListener('popstate', onPop)
    window.removeEventListener('hashchange', onHash)
  }
}
