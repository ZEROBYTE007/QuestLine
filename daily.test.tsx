import assert from 'node:assert/strict'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Daily } from './src/productivity/Daily'
import { createChallenge, backlog, progress, replaceDay, toggleDailyTask } from './src/productivity/challenges'
import { validateBackup } from './src/productivity/Backup'
import { build, day } from './src/data/mockData'
import { useGame, flushSave } from './src/store/useGameStore'
import { freshGame, personalGame, loadGame } from './src/store/migration'
import { awardProfile } from './src/store/profile'
import { rollToDay } from './src/store/season'

export async function verifyDaily() {
  const today = day()
  const base = personalGame(freshGame().profile, {
    ...build('No roadmap'), vacant: true, current: '', nodes: [], edges: [],
  })
  const start = today - 32
  const challenge = createChallenge('Read more', 'Books', start, ['Read', 'Take notes'])
  assert.equal(challenge.days.length, 30)
  assert.equal(toggleDailyTask(challenge, 1, 0, start), challenge)
  const partial = toggleDailyTask(challenge, 0, 0, start)
  assert.deepEqual(backlog(partial, start), [])
  assert.deepEqual(backlog(partial, start + 3), [0, 1, 2])
  assert.equal(partial.days[1][0].done, false)
  assert.equal(replaceDay(partial, 0, [], start + 1), partial)
  const edited = replaceDay(partial, 1, [{title:'Review', done:false}], start)
  assert.equal(edited.days[2][0].title, 'Read')
  assert.equal(progress(edited).total, 59)
  assert.equal(backlog(partial, today).length, 30)
  const rolled = rollToDay({ ...base, lastDay: start, challenges: [partial] }, today)
  assert.deepEqual(rolled.challenges, [partial])
  assert.equal(progress(partial).total, 60)
  let current = challenge
  let game = base
  for (let i = 0; i < 60; i++) {
    current = toggleDailyTask(current, Math.floor(i / 2), i % 2, today)
    game = awardProfile({ ...game, challenges: [current] })
    assert.equal(game.profile.badges.includes('Finish'), i + 1 >= 48)
    assert.equal(game.profile.badges.includes('Accomplishment'), i + 1 === 60)
  }
  assert.equal(game.daily, base.daily)
  assert.equal(game.profile.coins, base.profile.coins)
  assert.equal(backlog(current, today).length, 0)
  assert.equal(awardProfile(game), game)
  assert.deepEqual(validateBackup(JSON.stringify(game), false).challenges, [current])
  assert.throws(() => validateBackup(JSON.stringify({ ...game, challenges: [{ ...current, days: [] }] }), false))
  assert.equal(freshGame(true).challenges, undefined)

  const state = useGame.getState
  const root = createRoot(document.getElementById('root')!)
  const click = async (selector: string) => {
    const el = document.querySelector<HTMLButtonElement>(selector)
    assert.ok(el, selector)
    await act(async () => el.click())
  }
  const almost = toggleDailyTask(current, 0, 1, today)
  state().set({ game: { ...base, challenges: [almost] }, page: 'Daily', setup: undefined })
  await act(async () => root.render(<Daily/>))
  await click('.dc-tabs button:last-child')
  assert.equal(document.querySelectorAll('.dc-task').length, 1)
  assert.equal(document.querySelector('.dc-task')?.textContent, 'Take notes')
  await click('.dc-task')
  assert.equal(document.querySelectorAll('.dc-task').length, 0)
  assert.equal(document.querySelectorAll('.dc-badges [data-earned=true]').length, 2)
  assert.ok(state().game.profile.badges.includes('Accomplishment'))
  await click('.dc [role=status] button')
  assert.equal(document.querySelectorAll('.dc-task').length, 1)
  await click('.dc-task')
  assert.equal(state().game.profile.badges.filter(b => b === 'Accomplishment').length, 1)
  await act(async () => { flushSave() })
  assert.equal(loadGame(() => localStorage).game.challenges?.[0].days[0][1].done, true)
  await act(async () => root.unmount())
  console.log('Daily passed: 30 independent lists, missed days, late completion, exact badge thresholds, local saves and backup validation')
}
