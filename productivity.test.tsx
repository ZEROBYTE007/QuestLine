import assert from 'node:assert/strict'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { manage, FindRoadmap, FindShortcut, Switcher } from './src/productivity/Maps'
import { settle, startClock, toggleClock, left, clock } from './src/productivity/time'
import { validateBackup } from './src/productivity/Backup'
import { Today, UndoTask, Reopen } from './src/productivity/Today'
import { Focus, MiniClock } from './src/productivity/Focus'
import { entries, todayRows, requestTask, moveToToday } from './src/productivity/tasks'
import { NodeInspector } from './src/components/roadmap/NodeInspector'
import { stageImages, portableSave, readImage } from './src/store/images'
import { saveKey, demoKey, loadGame, freshGame, personalGame } from './src/store/migration'
import { useGame, flushSave, restoreGame } from './src/store/useGameStore'
import { parse, team, blueprint } from './src/world'
import { gameWriter } from './src/store/persistence'
import { levelProgress } from './src/store/profile'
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
  assert.equal(levelProgress({ ...g, lifetimeXp: 600, daily: 10 }), 20)
  assert.equal(levelProgress({ ...g, personal: false, lifetimeXp: 8625, xp: 965, daily: 10 }), 25)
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
  assert.equal(document.querySelectorAll('.today-group').length, 2)
  assert.ok(document.querySelector('[aria-label="Complete Read"]'))
  assert.ok(document.querySelector('[aria-label="Complete Walk"]'))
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
  await render(<Today />)
  await click('.ql-segments button:nth-child(2)')
  await click('.today-carry button')
  assert.equal(entries(state().game.maps[0]).find((t) => t.id === read.id)?.due, 0)
  assert.equal(state().game.xp, 0)
  assert.equal(state().game.active, 0)
  assert.equal(document.querySelector('.today-carry'), null)
  await click('.ql-segments button:nth-child(5)')
  await click('button[title="Move to today · Listen"]')
  await click('.ql-segments button:first-child')
  assert.ok(document.querySelector('[aria-label="Complete Listen"]'))
  assert.equal(document.querySelector('[aria-label="Complete Practice"]'), null)
  await click('[aria-label="Complete Read"]')
  assert.match(document.querySelector('.today-head')!.textContent!, /1 \/ 3/)
  await click('[aria-label="Reopen Read"]')
  await render(<Reopen />)
  await click('button.black')
  await render(null)
  const restricted = { ...g, teams: { ...g.teams, [a.id]: team('Duo', 'Other', { owner: 'Alex' }) } }
  assert.equal(moveToToday(restricted).count, 0)
  assert.equal(moveToToday({ ...g, maps: [{ ...a, paused: true }] }).count, 0)
  assert.equal(moveToToday({ ...g, maps: [{ ...a, archivedAt: 1 }] }).count, 0)
  assert.equal(moveToToday({ ...g, maps: [{ ...a, start: '2999-01-01' }] }).count, 0)
  const steps = parse('# Course\n## Week one\n## Week two')
  const week = steps.nodes[0]
  week.due = -5
  week.checked[0] = true
  const shifted = moveToToday({ ...g, maps: [steps], teams: { [steps.id]: team() } })
  assert.equal(shifted.count, 2)
  for (const m of [shifted.maps[0], parse(JSON.stringify(blueprint(shifted.maps[0])))])
    assert.deepEqual(entries(m).slice(0, 3).map((t) => t.due), [-5, 0, 0])
  state().set({ game: { ...g, maps: shifted.maps, lastDay: g.lastDay - 1 }, page: 'Map' })
  state().roll()
  assert.deepEqual(entries(state().game.maps[0]).slice(0, 3).map((t) => t.due), [-6, -1, -1])
  await render(<NodeInspector phaseId={steps.nodes[1].id} />)
  assert.match(document.querySelector('.phase-summary')!.textContent!, /Week two/)
  assert.equal(document.querySelectorAll('.questlist .task').length, 3)
  await render(null)
  state().set({ game: g, page: 'Quests' })
  state().save({ daily: 490, xp: 490, lifetimeXp: 490 })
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
  assert.throws(() => manage(single, a.id, 'delete'), /last roadmap/)
  const hidden = manage(single, a.id, 'archive')
  assert.equal(todayRows(hidden).length, 0)
  assert.equal(manage(hidden, a.id, 'restore').maps[0].archivedAt, undefined)
  assert.equal(single.teams[b.id], undefined)
  const pausedMap = manage(rename, b.id, 'pause')
  assert.ok(!todayRows(pausedMap).some((row) => row.map.id === b.id))
  assert.ok(todayRows(manage(pausedMap, b.id, 'resume')).some((row) => row.map.id === b.id))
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
  assert.equal(document.querySelector('.ql-results mark')?.textContent, 'Walk')
  await click('.ql-find .ql-segments button:nth-child(2)')
  assert.equal(document.querySelectorAll('.ql-results button').length, 0)
  await click('.ql-find .ql-segments button:nth-child(3)')
  assert.equal(document.querySelectorAll('.ql-results button').length, 1)
  await key(search, 'Enter')
  assert.equal(state().searchHit?.id, q.id)
  assert.equal(state().dialog, '')
  await render(null)
  console.log(
    'V5.6 passed Today, cross-map completion, undo, reopen confirmation, XP cap, archive, restore, deletion, dropdown and search',
  )
  const target = { mapId: b.id, id: q.id }
  // Keep the simulated session and its pause on the day selected in Activity.
  const now = new Date().setHours(12, 0, 0, 0)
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
  assert.match(document.querySelector('.focus-sessions')!.textContent!, /1 session.*Walk/)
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
  const timer = state().game.focus!
  await click('.ql-focus .ql-choice')
  await click('.ql-menu [role=option]:nth-child(2)')
  assert.equal(state().game.focus?.target?.mapId, a.id)
  assert.equal(state().game.focus?.remaining, timer.remaining)
  assert.equal(state().game.focus?.id, timer.id)
  const relinked = state().game
  const named = manage(relinked, a.id, 'rename', 'Evening Italian')
  assert.match(named.focus!.label!, /Evening Italian/)
  assert.equal(manage(named, a.id, 'archive').focus?.target, undefined)
  await click('.ql-focus .black')
  const resumed = state().game.focus!
  const xpBefore = state().game.xp
  await act(async () => state().set({ game: settle(state().game, resumed.end!) }))
  assert.match(document.querySelector('.ql-focus')!.textContent!, /Focus complete/)
  assert.equal(state().game.xp, xpBefore)
  assert.equal(state().game.focusLog!.filter((item) => item.id === timer.id).length, 1)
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
  assert.equal(validateBackup(JSON.stringify({ ...p, version: '5.5' }), false).version, '5.8')
  assert.throws(() => validateBackup(JSON.stringify({ ...source, active: 91 }), false))
  assert.throws(() => validateBackup(JSON.stringify({ ...source, maps: [b, b] }), false))
  assert.throws(() => validateBackup(JSON.stringify({ ...source, focusLog: [{ ...ended.focusLog![0], label: {} }] }), false))
  assert.throws(() => validateBackup(JSON.stringify({
    ...source, maps: [{ ...steps, nodes: [{ ...week, stepDue: { 1: 'bad date' } }, steps.nodes[1]] }], active: 0,
  }), false))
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
