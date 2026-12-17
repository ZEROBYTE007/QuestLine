import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { parseEnv } from 'node:util'
import { PGlite } from '@electric-sql/pglite'

const read = path => readFile(new URL(path, import.meta.url), 'utf8')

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

// Supply just the Supabase Auth interface referenced in B02. PostgreSQL itself
// enforces grants, role changes, RLS, constraints, triggers and transactions.
const authFixture = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    is_anonymous boolean not null default false,
    deleted_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    )::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Simulate a project with broad API defaults so missing revokes fail tests.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`

test('B02 isolates players and enforces admission in PostgreSQL', async t => {
  const db = new PGlite()
  try {
    await db.exec(authFixture)
    const migrations = await readdir(new URL('./migrations/', import.meta.url))
    for (const file of migrations.filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await read('./migrations/' + file))
    }

    const results = await db.exec(await read('./tests/database/b02.test.sql'))
    const lines = results.flatMap(result => result.rows.map(row => row.tap)).filter(Boolean)
    const plan = lines.shift()
    assert.ok(lines.length > 0)
    assert.equal(plan, '1..' + lines.length)
    lines.forEach((line, i) => {
      assert.ok(line.startsWith('ok ' + (i + 1) + ' - '), line)
      t.diagnostic(line)
    })
    const { rows } = await db.query('select count(*)::int as users from auth.users')
    assert.equal(rows[0].users, 0, 'test accounts must be rolled back')
  } catch (error) {
    if (error.where) t.diagnostic(error.where)
    throw error
  } finally {
    await db.close()
  }
})
