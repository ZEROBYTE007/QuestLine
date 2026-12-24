import assert from 'node:assert/strict'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { parse } from './src/world'
import { newProfile, awardProfile, daysToAfford, equip, wardrobe, goalPayout } from './src/store/profile'
import { ladder, levelFor, newProgression, rankInfo, rollToDay, dueRecap, startNextSeason } from './src/store/season'
import { freshGame, personalGame, loadGame, migrate } from './src/store/migration'
import { useGame, flushSave } from './src/store/useGameStore'
import { SeasonMonitor, SeasonRecapModal } from './src/components/modals/SeasonRecapModal'
import { xpLabel } from './src/productivity/tasks'

export async function verifySeason() {
  const state = useGame.getState
  const map = parse('# Study\n## Phase\n- Practice')
  const task = map.nodes.find((n: any) => n.kind === 'Quest')!
  task.xp = 80
  const base = personalGame(newProfile(), map)
  assert.equal(levelFor(base), 1)
  assert.equal(rankInfo(base.xp).name, 'Bronze III')
  assert.equal(ladder.length, 20)
  for (const [i, r] of ladder.entries()) {
    assert.equal(rankInfo(r.floor).name, r.name)
    if (i) assert.equal(rankInfo(r.floor - 1).name, ladder[i-1].name)
  }
  assert.equal(rankInfo(36000).progress, 100)
  assert.equal(rankInfo(45000).name, 'Apex')

  const legacy = (g: typeof base) => JSON.stringify({...g, version:'5.6'}, (key, value) =>
    key in newProgression() || key === 'goalDays' || key === 'wallet' ? undefined : value)
  const saves = new Map([
    ['questline.v5.6',legacy({...base, xp:1200})],
    ['questline.v5.6.demo',legacy(freshGame(true))],
  ])
  const storage = () => ({getItem:(key:string) => saves.get(key) ?? null, setItem:() => assert.fail('Unexpected migration write')})
  const old = loadGame(storage).game
  assert.equal(old.lifetimeXp,1200)
  assert.equal(old.xp,1200)
  assert.equal(levelFor(old),3)
  const demo = loadGame(storage,true).game
  assert.equal(demo.lifetimeXp,8500)
  assert.equal(migrate(demo).lifetimeXp,8500)
  assert.throws(() => migrate({...old,lifetimeXp:1}), /lifetime XP/)
  assert.throws(() => migrate({...old,profile:{...old.profile,coins:-1}}), /gold balance/)

  let player = base
  assert.equal(daysToAfford(player.profile,500),8)
  for (let i = 1; i <= 7; i++) {
    player = awardProfile({...player, daily:250, lastDay:base.lastDay + i * 2})
    assert.equal(awardProfile(player),player)
    assert.equal(goalPayout(player),i === 7 ? 150 : 50)
  }
  assert.equal(player.profile.coins,450)
  assert.equal(player.seasonGold,450)
  const glasses = wardrobe.find(i => i.name === 'Glasses')!
  const dressed = equip(player.profile,glasses,player.lastDay+1)
  assert.equal(dressed.coins,300)
  assert.equal(dressed.wallet[0].amount,-150)
  assert.equal(dressed.wallet[0].day,player.lastDay+1)
  assert.equal(equip(dressed,glasses).wallet.length,8)
  assert.equal(equip(dressed,wardrobe.find(i=>i.name === 'Crown')!),dressed)

  const ready = {...base, xp:440, lifetimeXp:440, daily:440, streak:7}
  assert.equal(xpLabel(ready,map,task),'+60 XP')
  state().set({game:ready, page:'Map', setup:undefined, dialog:'',selected:''})
  state().finish(task.id)
  const complete = state().game
  assert.equal(complete.daily,500)
  assert.equal(levelFor(complete),2)
  assert.equal(rankInfo(complete.xp).name,'Bronze I')
  assert.equal(complete.seasonTasks,1)
  assert.equal(complete.profile.coins,50)
  state().finish(task.id)
  assert.equal(state().game.lifetimeXp,440)
  assert.equal(state().game.seasonTasks,0)
  assert.equal(state().game.seasonPeak,500)
  state().finish(task.id)
  assert.equal(state().game.profile.coins,50)
  assert.equal(startNextSeason(complete,1),complete)

  const last = {...complete,day:90}
  const automatic = rollToDay(last,last.lastDay+1)
  assert.equal(automatic.day,1)
  assert.equal(automatic.daily,0)
  assert.equal(automatic.streak,7)
  assert.equal(automatic.seasonNumber,2)
  assert.equal(automatic.seasonHistory[0].xp,500)
  assert.equal(dueRecap(automatic),1)
  assert.equal(rollToDay(automatic,automatic.lastDay),automatic)
  const missed = rollToDay(last,last.lastDay+181)
  assert.equal(missed.seasonNumber,4)
  assert.equal(missed.streak,0)
  assert.equal(missed.seasonHistory.length,1)

  state().set({game:last,dialog:'proof'})
  const root = createRoot(document.getElementById('root')!)
  await act(async () => root.render(<SeasonMonitor />))
  assert.equal(state().dialog,'proof')
  await act(async () => state().set({dialog:''}))
  assert.equal(state().dialog,'recap')
  await act(async () => state().set({dialog:''}))
  assert.equal(state().dialog,'')
  assert.equal(dueRecap(rollToDay(state().game,last.lastDay+1)),undefined)
  await act(async () => {
    state().showRecap()
    root.render(<><SeasonMonitor/><SeasonRecapModal/></>)
  })
  const confirm = () => document.querySelector<HTMLButtonElement>('.season-final .black')!
  assert.equal(confirm().textContent,'Start new season')
  await act(async () => confirm().click())
  assert.equal(state().game.seasonNumber,1)
  assert.equal(confirm().textContent,'Confirm new season')
  await act(async () => confirm().click())
  await act(async () => root.unmount())
  const next = state().game
  assert.equal(next.seasonNumber,2)
  assert.equal(next.xp,0)
  assert.equal(next.lifetimeXp,500)
  assert.equal(next.daily,500)
  assert.equal(next.profile.coins,50)
  assert.equal(next.seasonGold,0)
  assert.equal(next.activityDays,last.activityDays)
  assert.equal(awardProfile(next),next)
  assert.equal(migrate(JSON.parse(JSON.stringify(next))).seasonHistory[0].rank,'Bronze I')
  state().startSeason(1)
  assert.equal(state().game,next)
  // Reopening a quest after a season change or on a later day is practice only.
  for (const game of [next,rollToDay(complete,complete.lastDay+1)]) {
    state().set({game})
    state().finish(task.id)
    assert.equal(state().game.lifetimeXp,500)
    state().finish(task.id)
    assert.equal(state().game.lifetimeXp,500)
    assert.equal(state().game.xp,game.xp)
    assert.equal(state().game.profile.coins,50)
  }
  flushSave()
  console.log('V5.7 passed rank and level boundaries, migration, bonuses, purchases, XP reversal, recap and season rollover')
}
