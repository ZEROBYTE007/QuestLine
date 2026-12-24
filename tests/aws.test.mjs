import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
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
    await db.exec('insert into auth."user" (id) values (\'' + actor + '\')')
    await db.query("select private.set_beta_admission($1,true,'Fixture')", [actor])
    await db.exec("set role authenticated; set request.jwt.claim.sub = '" + actor + "'")
    const {rows} = await db.query('select public.bootstrap() as player')
    assert.equal(rows[0].player.profile.user_id, actor)
    assert.equal(rows[0].player.player.playerId, actor)
  } catch (err) {
    t.diagnostic([err.detail, err.where, err.internalQuery].filter(Boolean).join(' '))
    throw err
  } finally {
    await db.close()
  }
})
