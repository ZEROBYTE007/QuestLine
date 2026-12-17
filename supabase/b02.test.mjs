import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEnv } from 'node:util'
import { migratedDatabase, read, runTap } from './pglite.mjs'

test('B02 keeps admission private and the example offline', async () => {
  const config = JSON.parse(await read('./config.jsonc'))
  assert.deepEqual(config.api.schemas, ['public'])
  assert.equal(config.api.auto_expose_new_tables, false)
  assert.equal(config.auth.enable_anonymous_sign_ins, false)
  const env = parseEnv(await read('../.env.example'))
  assert.equal(env.VITE_ONLINE_ENABLED, 'false')
  assert.equal(env.VITE_SUPABASE_URL, 'http://127.0.0.1:' + config.api.port)
  assert.equal(env.VITE_SUPABASE_PUBLISHABLE_KEY, '')
})

// The shared fixture supplies just the Supabase Auth interface. PostgreSQL itself
// enforces grants, role changes, RLS, constraints, triggers and transactions.
test('B02 isolates players and enforces admission in PostgreSQL', async t => {
  const db = await migratedDatabase()
  try {
    await runTap(db, './tests/database/b02.test.sql', t)
  } finally {
    await db.close()
  }
})
