import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { migratedDatabase, read, runTap } from './pglite.mjs'

test('Security invariants hold across every migration', async t => {
  const db = await migratedDatabase()
  try {
    await runTap(db, './tests/database/security.test.sql', t)
  } finally {
    await db.close()
  }
})

test('Local Auth keeps sign-in limits, short sessions and refresh-token rotation', async () => {
  const { auth } = JSON.parse(await read('./config.jsonc'))
  assert.equal(auth.enable_anonymous_sign_ins, false)
  // Google is the only sign-in method. Email and SMS logins stay off.
  assert.equal(auth.email.enabled, false)
  assert.equal(auth.sms.enabled, false)
  assert.ok(auth.jwt_expiry > 0 && auth.jwt_expiry <= 3600)
  assert.equal(auth.enable_refresh_token_rotation, true)
  assert.ok(auth.refresh_token_reuse_interval <= 10)
  for (const key of ['sign_in_sign_ups', 'token_refresh', 'token_verifications', 'anonymous_users']) {
    assert.ok(auth.rate_limit[key] > 0, key)
  }
})

// Tracked files are what reaches GitHub. Secrets and personal data must never be among them.
test('No secrets or private files are tracked', () => {
  const root = new URL('..', import.meta.url)
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const blocked = /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx|sqlite|db|dump)|.*\.sql\.gz|id_rsa.*|service[-_]?account.*\.json|credentials.*\.json)$/i
  assert.deepEqual(files.filter(f => blocked.test(f) && f !== '.env.example'), [])
  const secret = /sb_secret_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|GOCSPX-[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}/
  let hits = ''
  try {
    hits = execFileSync('git', ['grep', '-I', '-l', '-E', secret.source, '--', '.', ':!package-lock.json'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    if (error.status !== 1) throw error // git grep exits 1 when nothing matches
  }
  assert.equal(hits.trim(), '')
})
