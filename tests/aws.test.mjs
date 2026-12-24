import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { build } from 'esbuild'
import { authFixture } from '../supabase/pglite.mjs'

// Run the same five database suites against the AWS migrations. The provider
// changes subject types and proof of mailbox ownership, never map or task IDs.
const fixture = authFixture.replaceAll('auth.users', 'auth."user"')
  .replace('id uuid primary key', 'id text primary key')
  .replace('deleted_at timestamptz', '"emailVerified" boolean generated always as (not is_anonymous) stored')
  .replace('returns uuid', 'returns text').replace(')::uuid', ')')
function adapt(sql) {
  return sql.replaceAll('auth.users', 'auth."user"')
    .replace(/(auth.uid\(\) is distinct from '[\w-]+')::uuid/g, '$1::text')
    .replace(/([ab] constant) uuid :=/g, '$1 text :=')
    .replace(/pg_temp.id\('[ABCD]'\)/g, '$&::text')
}
test('Amplify Postgres follows the existing access, progress, rewards and security contracts', async t => {
  const db = new PGlite()
  try {
    await db.exec(fixture)
    for (const file of (await readdir('migrations')).filter(s => s.endsWith('.sql')).sort())
      await db.exec(await readFile('migrations/' + file, 'utf8'))
    for (const name of ['b02','b03','b04','b05','security']) {
      const sql = adapt(await readFile('supabase/tests/database/' + name + '.test.sql', 'utf8'))
      const rows = (await db.exec(sql)).flatMap(r => r.rows.map(row => row.tap)).filter(Boolean)
      assert.ok(rows.length > 1)
      assert.equal(rows.shift(), '1..' + rows.length)
      rows.forEach((row, i) => assert.ok(row.startsWith('ok ' + (i + 1) + ' - '), row))
      t.diagnostic(name + ': ' + rows.length + ' checks passed')
    }
    const actor = 'amplifyIdentityWithoutUuid'
    const other = 'secondAmplifyPlayer'
    for (const id of [actor, other]) {
      await db.query('insert into auth."user" (id) values ($1)', [id])
      await db.query("select private.set_beta_admission($1,true,'Fixture')", [id])
    }
    await db.exec("set role authenticated; set request.jwt.claim.sub = '" + actor + "'")
    const {rows} = await db.query('select public.bootstrap() as player')
    assert.equal(rows[0].player.profile.user_id, actor)
    assert.equal(rows[0].player.player.playerId, actor)
    // Exercise the payload produced by the online editor against real PostgreSQL.
    const bundle = await build({ entryPoints: ['src/backend/cloud.ts'], bundle: true, write: false, format: 'esm' })
    const { CloudAdapter } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
    const api = {
      async rpc(name, params) {
        if (name === 'create_map') {
          const { p_graph, p_state, p_request_id } = params
          await db.query('select public.create_map($1, $2, $3)', [p_graph, p_state, p_request_id])
        } else if (name === 'get_map') {
          const result = await db.query('select public.get_map($1) as map', [params.p_map_id])
          return result.rows[0].map
        } else assert.fail('Unexpected call ' + name)
      },
    }
    const owner = new CloudAdapter(actor, api)
    const map = await owner.createMap('Study plan', 'Academics', ['Review notes', 'Take a quiz'])
    assert.equal(map.progress.playerId, actor)
    assert.equal(map.graph.nodes.length, 2)
    assert.ok(map.graph.nodes.every(node => node.xp === 40))
    await db.exec("set request.jwt.claim.sub = '" + other + "'")
    await assert.rejects(new CloudAdapter(other, api).fetchMap(map.graph.id), /NOT_FOUND/)
    assert.deepEqual((await db.query('select public.bootstrap() as player')).rows[0].player.maps, [])
    t.diagnostic('Online roadmap creation and private map isolation passed for two Amplify player IDs')
  } catch (err) {
    t.diagnostic([err.detail, err.where, err.internalQuery].filter(Boolean).join(' '))
    throw err
  } finally {
    await db.close()
  }
})
