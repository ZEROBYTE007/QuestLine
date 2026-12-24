import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { migratedDatabase, read, runTap } from './pglite.mjs'

// The real local rules are the reference: transitionTask, rollToDay, startNextSeason,
// awardProfile and equip, bundled from src the same way as backend.test.cjs.
const root = fileURLToPath(new URL('..', import.meta.url))
const bundle = buildSync({
  stdin: {
    contents: [
      "export {identifySteps, splitMap} from './src/backend/graph'",
      "export {build} from './src/data/mockData'",
      "export {transitionTask} from './src/store/progress'",
      "export {rollToDay, startNextSeason} from './src/store/season'",
      "export {awardProfile, equip, newProfile, wardrobe} from './src/store/profile'",
      "export {personalGame} from './src/store/migration'",
      "export {taskById, tasks} from './src/components/map/tasks'",
    ].join('\n'),
    resolveDir: root,
  },
  platform: 'node', bundle: true, format: 'cjs', write: false,
}).outputFiles[0].text
const loaded = { exports: {} }
new Function('module', 'exports', 'require', bundle)(loaded, loaded.exports, createRequire(import.meta.url))
const {
  identifySteps, splitMap, build, transitionTask, rollToDay, startNextSeason,
  awardProfile, equip, newProfile, wardrobe, personalGame, taskById, tasks,
} = loaded.exports

test('B04 completion, undo, rewards and seasons enforce access and rules in PostgreSQL', async t => {
  const db = await migratedDatabase()
  try {
    await runTap(db, './tests/database/b04.test.sql', t)
  } finally {
    await db.close()
  }
})

const A = '50000000-0000-4000-8000-00000000000a'
const B = '50000000-0000-4000-8000-00000000000b'
const iso = day => new Date(day * 86400000).toISOString().slice(0, 10)

test('Retired coats are replaced without changing player items, balances or wallet history', async () => {
  const migration = '20261220000100_companion_catalog.sql'
  const db = await migratedDatabase({ before: migration })
  try {
    const replacements = { Tuxedo: 'Tux', Tabby: 'Pebble', Panda: 'Pip', Ginger: 'Honey' }
    for (const coat of Object.keys(replacements)) {
      const id = crypto.randomUUID()
      await db.query('insert into auth.users(id) values ($1)', [id])
      await db.query("select private.set_beta_admission($1, true, 'Fixture')", [id])
      await db.query('update public.player_totals set coins = 800 where user_id = $1', [id])
      for (const item of [coat, 'Glasses', 'Rose']) {
        await call(db, id, 'select public.purchase_item($1, gen_random_uuid()) as result', [item])
      }
    }
    const profiles = async () => (await db.query(`
      select user_id, cat_style, coins, owned from public.profiles
      join public.player_totals using (user_id) order by user_id`)).rows
    const wallet = async () => (await db.query('select * from public.wallet_events order by user_id, amount')).rows
    const before = await profiles(), history = await wallet()
    assert.equal(before.length, 4)
    assert.ok(before.some(p => p.owned.includes('Ginger') && p.coins === 150))
    await db.exec(await read('./migrations/' + migration))
    assert.deepEqual(await profiles(), before.map(p => ({
      ...p, cat_style: { ...p.cat_style, coat: replacements[p.cat_style.coat] },
    })))
    assert.deepEqual(await wallet(), history)
  } finally {
    await db.close()
  }
})

async function call(db, user, sql, params = []) {
  return db.transaction(async tx => {
    await tx.exec("set local role authenticated; select set_config('request.jwt.claim.sub', '" + user + "', true)")
    return (await tx.query(sql, params)).rows[0]?.result
  })
}
// A rejected command rolls back everything, including its own day rollover, so roll again
// with the read-only get_player before comparing.
async function rejects(db, user, promise, code) {
  await assert.rejects(promise, e => e.message === code, 'expected ' + code)
  await call(db, user, 'select public.get_player() as result')
}
// Seeded, so a failure names a sequence that can be replayed.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// Everything the local game shows the player after a change, read from both sides.
async function compare(db, player, label) {
  const { user, mapId } = player
  const g = player.game
  const m = g.maps.find(v => v.id === mapId)
  const { rows: [s] } = await db.query(`
    select t.*, t.last_day - date '1970-01-01' as day_number,
      coalesce(t.claimed_day - date '1970-01-01', -1) as claimed, f.cat_style, p.goal,
      (select current_node_id from public.map_progress where user_id = t.user_id and map_id = $2) as current
    from public.player_totals t join public.profiles f using (user_id) join public.preferences p using (user_id)
    where t.user_id = $1`, [user, mapId])
  assert.deepEqual({
    xp: s.season_xp, daily: s.daily_xp, lifetime: s.lifetime_xp, streak: s.streak, idle: s.idle_days,
    coins: s.coins, goal: s.goal, goalDays: s.goal_days, claimed: s.claimed, season: s.season_number,
    day: s.season_day, lastDay: s.day_number, tasks: s.season_tasks, bosses: s.season_bosses,
    gold: s.season_gold, peak: s.season_peak, recap: s.recap_seen_through, stats: s.stats,
    badges: s.badges, owned: s.owned, outfit: s.cat_style, current: s.current,
  }, {
    xp: g.xp, daily: g.daily, lifetime: g.lifetimeXp, streak: g.streak, idle: g.idleDays,
    coins: g.profile.coins, goal: g.profile.goal, goalDays: g.profile.goalDays, claimed: g.profile.claimedDay,
    season: g.seasonNumber, day: g.day, lastDay: g.lastDay, tasks: g.seasonTasks, bosses: g.seasonBosses,
    gold: g.seasonGold, peak: g.seasonPeak, recap: g.recapSeenThrough, stats: g.stats,
    badges: g.profile.badges.filter(b => b !== 'Night Owl'), owned: g.profile.owned,
    outfit: g.profile.outfit, current: m.current,
  }, label)

  const { rows: done } = await db.query(
    'select task_id, done from public.task_progress where user_id = $1 and map_id = $2', [user, mapId])
  const serverDone = Object.fromEntries(done.map(r => [r.task_id, r.done]))
  for (const task of player.tasks)
    assert.equal(serverDone[task.server] ?? false, !!taskById(m, task.local).done, label + ' · done ' + task.local)

  const { rows: days } = await db.query(`select local_day - date '1970-01-01' as day, xp, tasks
    from public.daily_activity where user_id = $1 order by local_day`, [user])
  const localDays = Object.entries(g.activityDays).map(([day, v]) => ({ day: +day, ...v }))
    .sort((a, b) => a.day - b.day)
  assert.deepEqual(days, localDays, label + ' · activity')

  // The ledgers explain the cached totals.
  const { rows: [sum] } = await db.query(`select
      (select coalesce(sum(delta), 0)::int from public.xp_events where user_id = $1) as lifetime,
      (select coalesce(sum(delta), 0)::int from public.xp_events where user_id = $1 and season_number = $2) as season,
      (select coalesce(sum(amount), 0)::int from public.wallet_events where user_id = $1) as coins`,
    [user, s.season_number])
  assert.deepEqual(sum, { lifetime: s.lifetime_xp, season: s.season_xp, coins: s.coins }, label + ' · ledger')
}

// Set B04_SEED to replay or explore one sequence. The default seeds each reach every rule.
const seeds = process.env.B04_SEED ? [Number(process.env.B04_SEED)] : [4, 9, 13]
for (const seed of seeds) test(`B04 matches the local reward rules move for move for two players on one map (seed ${seed})`, async () => {
  const db = await migratedDatabase()
  try {
    const day0 = 20800
    let today = day0
    const setClock = () => db.query(`insert into private.clock (frozen_at) values ($1)
      on conflict (id) do update set frozen_at = excluded.frozen_at`, [iso(today) + 'T12:00:00Z'])
    await setClock()
    // Hundreds of moves run in a few seconds. The per-minute limit has its own test.
    await db.exec(`update private.limits set commands_per_minute = 100000;
      insert into auth.users (id) values ('${A}'), ('${B}');
      select private.set_beta_admission('${A}', true, 'B04 parity A');
      select private.set_beta_admission('${B}', true, 'B04 parity B');`)

    // A template with a text-proof challenge and an optional quest, so every rule is reachable.
    const map = identifySteps(build('Full-Stack Backend Engineer'))
    const quests = map.nodes.filter(n => n.kind === 'Quest')
    Object.assign(quests[0], { optional: true })
    Object.assign(quests[1], { challenge: true, proofType: 'text' })
    const { graph, progress } = splitMap(map, A)
    await call(db, A, 'select public.create_map($1::jsonb, $2::jsonb, gen_random_uuid()) as result',
      [JSON.stringify(graph), JSON.stringify(progress.state)])
    await db.exec(`select private.add_map_member('${map.id}', '${B}', 'player')`)

    const taskList = map.nodes.flatMap(n => n.kind === 'Phase'
      ? n.stepIds.map((server, i) => ({ local: n.id + ':' + i, server }))
      : [{ local: n.id, server: n.id }])
    const players = [A, B].map((user, i) => {
      const game = personalGame({ ...newProfile(), goal: i ? 250 : 100 }, structuredClone(map))
      return { user, mapId: map.id, tasks: taskList, game: { ...game, lastDay: day0 } }
    })
    await call(db, A, 'select public.set_goal(100, gen_random_uuid()) as result')
    for (const p of players) await compare(db, p, 'start')

    const proof = { name: 'You', title: 'Proof', detail: 'Done', respect: 0 }
    const next = random(seed)
    const pick = list => list[Math.floor(next() * list.length)]
    let last
    for (let step = 1; step <= 400; step++) {
      const r = next()
      const p = r >= 0.62 && r < 0.72 && last ? last.p : pick(players)
      let label
      if (r < 0.12) {
        today += pick([1, 1, 1, 2, 3, 7, 30, 89, 95])
        await setClock()
        continue
      }
      p.game = rollToDay(p.game, today)
      if (r < 0.62) {
        const task = pick(p.tasks)
        const m = p.game.maps.find(v => v.id === p.mapId)
        const done = !!taskById(m, task.local).done
        const result = transitionTask(p.game, task.local, done ? undefined : proof, undefined, p.mapId)
        assert.equal(result?.kind, 'updated')
        p.game = result.game
        const { rows: [v] } = await db.query(`select coalesce((select version from public.task_progress
          where user_id = $1 and task_id = $2), 0)::int as version`, [p.user, task.server])
        const request = crypto.randomUUID()
        const sql = done
          ? ['select public.reopen_task($1, $2, $3, $4) as result', [p.mapId, task.server, v.version, request]]
          : ['select public.complete_task($1, $2, $3, $4::jsonb, $5) as result',
            [p.mapId, task.server, v.version, JSON.stringify({ detail: 'Done' }), request]]
        const answer = await call(db, p.user, ...sql)
        assert.equal(answer.done, !done)
        last = { p, sql, answer }
        label = `step ${step} ${done ? 'reopen' : 'complete'} ${task.local}`
      } else if (r < 0.72 && last) {
        // A retried request returns its first result; the same change under a new ID is a no-op.
        assert.deepEqual(await call(db, last.p.user, ...last.sql), last.answer)
        const params = [...last.sql[1]]
        params[params.length - 1] = crypto.randomUUID()
        const again = await call(db, last.p.user, last.sql[0], params)
        assert.equal(again.xp, 0)
        assert.equal(again.done, last.answer.done)
        label = `step ${step} retry`
      } else if (r < 0.8) {
        const goal = pick([100, 250, 400])
        p.game = awardProfile({ ...p.game, profile: { ...p.game.profile, goal } })
        await call(db, p.user, 'select public.set_goal($1, gen_random_uuid()) as result', [goal])
        label = `step ${step} goal ${goal}`
      } else if (r < 0.92) {
        const before = p.game.profile
        // Cover a real debit even when most of the catalog is free.
        const affordable = wardrobe.filter(i => i.price > 0 && i.price <= before.coins && !before.owned.includes(i.name))
        const item = pick(!before.owned.length && affordable.length ? affordable : wardrobe)
        const after = equip(before, item)
        const query = call(db, p.user, 'select public.purchase_item($1, gen_random_uuid()) as result', [item.name])
        if (after === before) await rejects(db, p.user, query, 'INSUFFICIENT_GOLD')
        else await query
        p.game = { ...p.game, profile: after }
        label = `step ${step} buy ${item.name}`
      } else {
        const expected = p.game.seasonNumber
        const started = startNextSeason(p.game, expected)
        const query = call(db, p.user, 'select public.start_season($1, gen_random_uuid()) as result', [expected])
        if (started === p.game) await rejects(db, p.user, query, 'SEASON_NOT_OVER')
        else await query
        p.game = started
        label = `step ${step} season ${expected}`
      }
      await compare(db, p, label)
    }
    const { rows: [seen] } = await db.query(`select
      (select count(*)::int from public.season_results) as seasons,
      (select count(*)::int from public.wallet_events where reason = 'goal') as goals,
      (select count(*)::int from public.xp_events where reason = 'reopen') as undos,
      (select count(*)::int from public.wallet_events where reason = 'purchase') as purchases`)
    // The sequence must actually reach seasons, goals, undos and purchases to prove anything.
    if (!process.env.B04_SEED)
      for (const [name, count] of Object.entries(seen)) assert.ok(count > 0, 'sequence never reached ' + name)
  } finally {
    await db.close()
  }
})
