import assert from 'node:assert/strict'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { manage, FindRoadmap, FindShortcut, Switcher } from './src/productivity/Maps'
import { settle, startClock, toggleClock, left, clock } from './src/productivity/time'
import { validateBackup } from './src/productivity/Backup'
import { Today, UndoTask, Reopen } from './src/productivity/Today'
import { Focus, MiniClock } from './src/productivity/Focus'
import { entries, todayRows, requestTask } from './src/productivity/tasks'
import { stageImages, portableSave, readImage } from './src/store/images'
import { saveKey, demoKey, loadGame, freshGame, personalGame } from './src/store/migration'
import { useGame, flushSave, restoreGame } from './src/store/useGameStore'
import { parse, team } from './src/world'
import { gameWriter } from './src/store/persistence'
import { ActivityGrid } from './src/components/profile/ActivityGrid'

export async function verifyProductivity() {
  const state = useGame.getState
  const a = parse('# Italian\n## Language\n- Read')
  const b = parse('# Fitness\n## Outdoors\n- Walk')
  const read = a.nodes.find((n: any) => n.kind === 'Quest')!
  Object.assign(read, { due: -1, unscheduled: false })
  a.nodes.push(
    { ...read, id: 'practice', due: 2, title: 'Practice' },
    { ...read, id: 'listen', unscheduled: true, title: 'Listen' },
  )
  const p = personalGame(state().game.profile, a)
  const q = b.nodes.find((n: any) => n.kind === 'Quest')!
  Object.assign(q, { xp: 70, due: 0, unscheduled: false })
  const g = { ...p, maps: [a, b], teams: { [a.id]: team(), [b.id]: team() } }
  state().set({ game: g, page: 'Quests', setup: undefined, dialog: '' })
  flushSave()
  assert.ok(todayRows(g).find((r) => r.map.id === b.id))
  assert.equal(
    todayRows({
      ...g,
      maps: [
        { ...a, paused: true },
        { ...b, archivedAt: 1 },
      ],
    }).length,
    0,
  )
  const root = createRoot(document.getElementById('root')!)
  const render = async (el: any) => {
    await act(async () => {
      root.render(el)
    })
  }
  const click = async (selector: string) => {
    const el = document.querySelector<HTMLElement>(selector)
    assert.ok(el, selector)
    await act(async () => el.click())
  }
  const key = async (el: Element | Window, k: string, modifier = false) => {
    await act(async () => {
      el.dispatchEvent(
        new window.KeyboardEvent('keydown', {
          key: k,
          ctrlKey: modifier,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
  }
  await render(
    <>
      <Today />
      <UndoTask />
    </>,
  )
  assert.ok(document.querySelector('.ql-today'))
  for (const [index, title] of [
    [2, 'Read'],
    [3, 'Practice'],
    [5, 'Listen'],
  ] as const) {
    await click('.ql-segments button:nth-child(' + index + ')')
    assert.ok(document.querySelector('[aria-label="Complete ' + title + '"]'))
    assert.equal(document.querySelector('[aria-label="Complete Walk"]'), null)
  }
  await click('.ql-segments button:first-child')
  await click('[aria-label="Complete Walk"]')
  assert.equal(state().page, 'Quests')
  assert.equal(state().game.active, 0)
  assert.equal(state().game.daily, 70)
  assert.ok(entries(state().game.maps[1]).find((t) => t.id === q.id)?.done)
  await click('#root > button')
  assert.equal(state().game.daily, 0)
  assert.equal(state().game.streak, 0)
  await click('[aria-label="Complete Walk"]')
  await click('.ql-segments button:nth-child(4)')
  await click('[aria-label="Reopen Walk"]')
  assert.equal(state().dialog, 'reopen')
  assert.equal(state().game.xp, 70)
  await render(<Reopen />)
  await click('button.black')
  assert.equal(state().game.xp, 0)
  assert.equal(state().page, 'Quests')
  await render(null)
  state().save({ daily: 490, xp: 490 })
  requestTask(b, q.id)
  assert.equal(state().game.xp, 500)
  state().finish(q.id, undefined, undefined, b.id)
  assert.equal(state().game.xp, 490)
  const rename = manage(state().game, b.id, 'rename', '  Evening walks  ')
  assert.equal(rename.maps[1].title, 'Evening walks')
  const archived = manage(rename, b.id, 'archive')
  assert.equal(
    todayRows(archived).some((r) => r.map.id === b.id),
    false,
  )
  const restored = manage(archived, b.id, 'restore')
  assert.equal(restored.active, 1)
  const single = manage(restored, b.id, 'delete')
  assert.equal(single.active, 0)
  const blank = manage(single, a.id, 'delete')
  assert.ok(blank.maps[0].vacant)
  assert.equal(todayRows(blank).length, 0)
  state().set({ game: g, page: 'Map', dialog: '' })
  await render(
    <>
      <Switcher />
      <FindShortcut />
    </>,
  )
  await click('[role="combobox"]')
  assert.equal(document.querySelectorAll('.map-menu [role="option"]').length, 3)
  const trigger = document.querySelector('[role="combobox"]')!
  await key(trigger, 'ArrowDown')
  await key(trigger, 'Enter')
  assert.equal(state().game.active, 1)
  assert.equal(document.querySelector('.ql-menu'), null)
  await key(window, 'f', true)
  assert.equal(state().dialog, 'find')
  await render(<FindRoadmap />)
  const search = document.querySelector('.ql-find input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(
      search,
      'walk',
    )
    search.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  assert.deepEqual(state().searchMatches, [q.id])
  await key(search, 'Enter')
  assert.equal(state().searchHit?.id, q.id)
  assert.equal(state().dialog, '')
  await render(null)
  console.log(
    'V5.6 passed Today, cross-map completion, undo, reopen confirmation, XP cap, archive, restore, deletion, dropdown and search',
  )
  const target = { mapId: b.id, id: q.id },
    now = Date.now()
  const paused = toggleClock(startClock(25, target, 'Walk', now), now + 30000)
  assert.equal(clock(left(paused, now + 90000)), '24:30')
  const running = toggleClock(paused, now + 120000)
  const loaded = { ...state().game, focus: running }
  state().set({ game: loaded })
  const reload = loadGame(() => localStorage).game
  assert.deepEqual(reload.focus, running)
  assert.equal(settle(reload, now), reload)
  const ended = settle(reload, running.end! + 1000)
  assert.deepEqual([ended.xp, ended.daily, ended.streak], [reload.xp, reload.daily, reload.streak])
  assert.equal(ended.focusLog![0].seconds, 1500)
  assert.equal(settle({ ...ended, focus: running }, running.end! + 1000).focusLog!.length, 1)
  state().set({ game: ended, focusTarget: target })
  await render(<ActivityGrid days={{}} today={ended.lastDay} log={ended.focusLog} />)
  await click('.focus-history button:last-child')
  assert.match(document.querySelector('.focus-history')!.textContent!, /25m focused/)
  await render(
    <>
      <Focus />
      <MiniClock />
    </>,
  )
  assert.match(document.querySelector('.ql-choice')!.textContent!, /Walk/)
  await click('.ql-focus .black')
  assert.ok(state().game.focus)
  assert.equal(state().game.focus?.target?.mapId, b.id)
  assert.ok(document.querySelector('.mini-clock'))
  await click('.ql-focus .black')
  assert.equal(state().game.focus?.end, undefined)
  await render(null)
  console.log(
    'V5.6 passed linked focus, clock persistence, pause/resume, completion exactly once, no XP and focus heatmap',
  )
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
  const source = {
    ...ended,
    proofs: [{ name: 'You', title: 'Hike', detail: 'Hill', image, respect: 1 }],
    social: {
      ...ended.social!,
      posts: [
        {
          id: 'post',
          author: 'You',
          time: now,
          road: 'Fitness',
          kind: 'Proof' as const,
          text: 'Proof',
          image,
          squad: false,
        },
      ],
    },
  }
  const staged = await stageImages(source)
  const id = staged.proofs[0].image!
  assert.ok(id.startsWith('idb:'))
  assert.equal(await readImage(id), image)
  assert.throws(() => validateBackup(JSON.stringify(staged), false), /device-only/)
  const json = await portableSave(staged)
  assert.equal(json.includes('idb:'), false)
  assert.throws(() => validateBackup(json, true), /personal/)
  assert.throws(() => validateBackup('not json', false))
  assert.throws(() => validateBackup(JSON.stringify({ ...source, welcome: true }), false))
  assert.equal(validateBackup(JSON.stringify({ ...p, version: '5.5' }), false).version, '5.6')
  assert.throws(() => validateBackup(JSON.stringify({ ...source, active: 91 }), false))
  assert.throws(() => validateBackup(JSON.stringify({ ...source, maps: [b, b] }), false))
  const imported = await stageImages(validateBackup(json, false))
  assert.notEqual(imported.proofs[0].image, id)
  assert.equal(await readImage(imported.social!.posts[0].image!), image)
  const demo = localStorage.getItem(demoKey)
  restoreGame(imported, state().game)
  const roundtrip = loadGame(() => localStorage).game
  assert.equal(roundtrip.maps.length, 2)
  assert.equal(roundtrip.focusLog?.length, 1)
  assert.equal(JSON.parse(await portableSave(roundtrip)).proofs[0].image, image)
  assert.equal(localStorage.getItem(demoKey), demo)
  assert.ok(validateBackup(JSON.stringify({ ...freshGame(), demo: true }), true))
  flushSave()
  const incoming = { ...roundtrip, focus: running }
  const send = (game: any) => {
    const newValue = JSON.stringify(game)
    localStorage.setItem(saveKey, newValue)
    window.dispatchEvent(new window.StorageEvent('storage', { key: saveKey, newValue }))
  }
  send(incoming)
  assert.equal(state().game.focus?.id, running.id)
  const session = loadGame(() => localStorage)
  const finishA = gameWriter(session, (msg) => assert.equal(msg, ''))
  const finishB = gameWriter(session, (msg) => assert.equal(msg, ''))
  finishA.schedule(settle(session.game, running.end!), true)
  finishB.schedule(settle(session.game, running.end!), true)
  assert.equal(finishA.serialized(), finishB.serialized())
  assert.equal(loadGame(() => localStorage).game.focusLog!.filter((v) => v.id === running.id).length, 1)
  finishA.retire()
  finishB.retire()
  send(settle(session.game, running.end!))
  state().updateProfile({ name: 'Uncommitted change' })
  send({ ...incoming, xp: 123 })
  flushSave()
  assert.ok(state().storageWarning)
  assert.equal(JSON.parse(localStorage.getItem(saveKey)!).xp, 123)
  assert.equal(state().game.profile.name, 'Uncommitted change')
  await act(async () => root.unmount())
  console.log(
    'V5.6 passed portable proof and post images, invalid backup rejection, demo isolation, clean-tab sync and conflict protection',
  )
}
