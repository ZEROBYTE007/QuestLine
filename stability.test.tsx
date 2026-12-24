import assert from 'node:assert/strict'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createId } from './src/lib/id'
import { installNavigation } from './src/navigation'
import { ErrorBoundary } from './src/components/Recovery'
import { demoKey, freshGame, personalGame, loadGame, migrate, saveKey } from './src/store/migration'
import { gameWriter } from './src/store/persistence'
import { goalFor, levelFor } from './src/store/profile'
import { useGame, flushSave, rank } from './src/store/useGameStore'
import { blueprint, parse } from './src/world'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export async function verifyStability() {
  const id = createId({ getRandomValues: crypto.getRandomValues.bind(crypto) } as Crypto)
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  const game = personalGame(freshGame().profile, parse('# Test map\n## Phase\n- Study'))
  assert.equal(game.profile.theme, 'Light')
  assert.equal(game.profile.accent, 'Black')
  for (const accent of ['Blue', 'Black', 'Gold', 'Sage', 'Rose']) {
    const profile = { ...game.profile, theme: 'System', accent }
    const restored = migrate({ ...game, profile })
    assert.equal(restored.profile.theme, 'System')
    assert.equal(restored.profile.accent, accent === 'Blue' ? 'Black' : accent)
    assert.deepEqual(migrate(restored).profile, restored.profile)
  }
  for (const [coat, replacement] of Object.entries({ Panda: 'Pip', Tuxedo: 'Tux', Tabby: 'Pebble', Ginger: 'Honey' })) {
    const outfit = { ...game.profile.outfit, coat, collar: 'Rose', accessory: 'Glasses' }
    const profile = { ...game.profile, outfit, catName: 'Biscuit', coins: 70, owned: ['Glasses'],
      wallet: [{ day: 7, label: 'Glasses', amount: -150 }] }
    const restored = migrate({ ...game, profile })
    assert.deepEqual(restored.profile, { ...profile, outfit: { ...outfit, coat: replacement } })
    assert.deepEqual(migrate(restored).profile, restored.profile)
  }
  const partial = JSON.stringify({ ...game, version: undefined, profile: { name: 'Kai', outfit: { coat: 'Panda' } } })
  for (const version of ['5.6', '5.5', '5.4', '5.3', '5.2', '5.1', '5', '2']) {
    const saved = new Map([[saveKey, '{broken'], ['questline.v' + version, partial]])
    const restored = loadGame(() => ({
      getItem: key => saved.get(key) ?? null,
      setItem: (key, val) => { saved.set(key, val) },
    }))
    assert.equal(restored.game.profile.name, 'Kai')
    assert.equal(restored.game.profile.outfit.coat, 'Pip')
    assert.equal(restored.game.profile.outfit.effect, 'No effect')
    assert.equal(restored.game.profile.accent, 'Black')
    assert.equal(restored.game.version, '5.8')
    assert([...saved].some(([key, value]) => key.startsWith('questline.backup.') && value === '{broken'))
  }
  const blocked = loadGame(() => ({
    getItem: key => key === saveKey ? '{"maps":[]}' : null,
    setItem: () => { throw Error('Full') },
  }))
  assert.equal(blocked.blocked, true)
  const example = JSON.stringify({ ...blueprint(game.maps[0]), imported: true, pdfName: 'subject.pdf' })
  assert.equal(parse(example).imported, false)
  const large = JSON.parse(example)
  large.nodes[0].steps = Array(81).fill('Review')
  assert.throws(() => parse(JSON.stringify(large)), /80 steps/)
  assert.equal(parse(JSON.stringify(large), {fromPdf:true}).nodes[0].steps.length, 81)
  assert.throws(() => parse('{oops'), /valid Questline blueprint/)

  const testState = useGame.getState()
  const activeMap = game.maps[game.active]
  const quest = activeMap.nodes.find(node => node.kind === 'Quest' && !node.done)!
  testState.set({page:'Quests', game:{...game, daily:500}})
  testState.finish(quest.id)
  assert.equal(useGame.getState().page, 'Quests')
  assert.equal(useGame.getState().jump, undefined)
  assert.match(useGame.getState().toast, /Daily XP cap reached/)
  assert(!useGame.getState().toast.includes('+0 XP'))
  testState.finish(quest.id)
  flushSave()
  const original = localStorage.getItem(saveKey)
  let warning = ''
  const writer = gameWriter({ game, original }, text => { warning = text })
  const detach = writer.attach()
  for (let i=1; i<=50; i++) writer.schedule({ ...game, xp: i })
  assert.equal(localStorage.getItem(saveKey), original)
  await wait(350)
  const storedXP = () => JSON.parse(localStorage.getItem(saveKey)!).xp
  assert.equal(storedXP(), 50)
  writer.schedule({ ...game, xp: 51 })
  window.dispatchEvent(new Event('pagehide'))
  assert.equal(storedXP(), 51)
  writer.schedule({ ...game, xp: 52 })
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
  Reflect.deleteProperty(document, 'visibilityState')
  assert.equal(storedXP(), 52)
  writer.schedule({ ...game, profile: { ...game.profile, photo: 'x'.repeat(5100000) } }, true)
  assert.match(warning, /full or unavailable/)
  assert.equal(storedXP(), 52)
  writer.schedule({ ...game, xp: 53 }, true)
  assert.equal(warning, '')
  localStorage.setItem(saveKey, original!)
  writer.schedule(game, true)
  assert.match(warning, /Another tab/)
  assert.equal(localStorage.getItem(saveKey), original)
  detach()

  window.history.replaceState(null, '', '/questline/#/profile/friends')
  const stop = installNavigation()
  const state = useGame.getState
  assert.equal(state().profileTab, 'Friends')
  state().set({ page: 'Studio' })
  assert.equal(location.hash, '#/studio')
  const dialog = document.createElement('dialog')
  document.body.append(dialog)
  dialog.oncancel = () => { dialog.remove() }
  dialog.showModal()
  await wait(10)
  window.history.back()
  await wait(40)
  assert(!dialog.isConnected)
  assert.equal(state().page, 'Studio')
  window.history.back()
  await wait(40)
  assert.equal(state().page, 'Profile')
  assert.equal(state().profileTab, 'Friends')
  assert.equal(location.pathname, '/questline/')
  location.hash = '#join=QL-TEST'
  await wait(40)
  assert.equal(state().dialog, 'join')
  assert.equal(state().player, 'QL-TEST')
  stop()

  const root = createRoot(document.getElementById('root')!)
  function Broken(): never { throw Error('Test page failure') }
  const report = console.error
  try {
    console.error = () => {}
    await act(async () => root.render(<><header>Navigation</header><ErrorBoundary area="Map"><Broken /></ErrorBoundary></>))
    assert(document.querySelector('header')?.textContent === 'Navigation')
    assert(document.querySelector('[role="alert"]')?.textContent?.includes('Download my save'))
  } finally {
    console.error = report
    await act(async () => root.unmount())
  }
  console.log('Migration, recovery, storage, ID fallback, navigation, dialog Back and blueprint checks passed')

  // A demo visit before sign-up must not create a personal save.
  assert.equal(loadGame(() => ({getItem: () => null, setItem: () => assert.fail()})).welcome, true)
  state().reset()
  const marker = localStorage.getItem(saveKey)
  assert.deepEqual(JSON.parse(marker!), {welcome:true})
  state().switchMode(true)
  assert.equal(state().game.demo, true)
  assert.equal(state().setup, undefined)
  state().updateProfile({catName:'Demo cat'})
  state().switchMode(false)
  assert.equal(state().setup, 'welcome')
  assert.equal(localStorage.getItem(saveKey), marker)
  assert.equal(JSON.parse(localStorage.getItem(demoKey)!).profile.catName, 'Demo cat')
  state().set({setup:'style'})
  state().updateProfile({name:'Kai',username:'kai_55',catName:'Kumo',goal:100,
    outfit: {...state().game.profile.outfit,coat:'Tabby'},accent:'Sage',theme:'Dark'})
  flushSave()
  assert.equal(localStorage.getItem(saveKey), marker)
  const map = parse('# Study plan\n## Fundamentals\n- Read chapter one')
  state().addJourney(map, state().game.squad)
  const personal = state().game
  assert.equal(state().setup, undefined)
  assert.equal(personal.maps.length, 1)
  assert.equal(personal.maps[0].id, map.id)
  assert.equal(personal.squad.mode, 'Solo')
  assert.equal(personal.social!.threads[0].id, 'Notes')
  assert.deepEqual([personal.friends, personal.requests, personal.proofs, personal.social!.posts], [[],[],[],[]])
  assert.deepEqual([personal.xp,personal.daily,personal.day,personal.streak,levelFor(personal),rank(0,personal)], [0,0,1,0,1,'Bronze III'])
  assert.deepEqual(personal.profile.badges, ['Explorer'])
  assert.equal(personal.profile.coins, 0)
  assert.equal(personal.profile.tourDone, false)
  assert.equal(goalFor(personal), 100)
  assert.equal(personal.profile.outfit.coat, 'Pebble')
  assert.equal(JSON.parse(localStorage.getItem(saveKey)!).profile.catName, 'Kumo')
  state().updateProfile({goal:400,tourDone:true})
  state().save({daily:120,xp:120,lifetimeXp:120})
  state().updateProfile({goal:100})
  assert.equal(state().game.profile.coins, 50)
  state().updateProfile({goal:250})
  state().updateProfile({goal:100})
  assert.equal(state().game.profile.coins, 50)
  state().switchMode(true)
  assert.equal(state().game.profile.catName,'Demo cat')
  const saved = localStorage.getItem(saveKey)
  state().reset()
  state().switchMode(false)
  assert.deepEqual(JSON.parse(localStorage.getItem(saveKey)!), JSON.parse(saved!))
  assert.equal(state().game.profile.tourDone, true)
  assert.equal(state().game.profile.name, 'Kai')
  assert.equal(state().game.profile.coins, 50)
  assert.equal(state().game.xp, 120)
  localStorage.setItem('questline.v5.4',partial)
  state().reset()
  assert.equal(loadGame(()=>localStorage).welcome, true)
  assert.equal(localStorage.getItem('questline.v5.4'),partial)
  console.log('V5.6 clean start, daily reward, demo isolation, profile persistence and reset passed')
}
