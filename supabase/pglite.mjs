// Shared by the embedded database tests. PGlite runs real PostgreSQL in memory, so grants,
// row-level security, constraints, triggers and transactions are enforced as on Supabase.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

export const read = path => readFile(new URL(path, import.meta.url), 'utf8')

// Supply just the Supabase Auth interface the migrations reference.
export const authFixture = `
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
  -- Simulate a project with broad API defaults so a missing revoke fails a test.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

// Stop before a named migration when a test needs to seed an older database.
export async function migratedDatabase({ before } = {}) {
  const db = new PGlite()
  await db.exec(authFixture)
  const files = await readdir(new URL('./migrations/', import.meta.url))
  if (before) assert.ok(files.includes(before), 'Unknown migration ' + before)
  for (const file of files.filter(name => name.endsWith('.sql')).sort()) {
    if (file === before) break
    await db.exec(await read('./migrations/' + file))
  }
  return db
}

// Run a TAP-style SQL file and report each line. The file must roll back its fixtures.
export async function runTap(db, path, t) {
  try {
    const results = await db.exec(await read(path))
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
  }
}
