// Offline browser integration. The SDK and migrations are real. The Auth provider
// and the PostgREST HTTP boundary below use only in-process fictional data.
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { migratedDatabase } from '../../supabase/pglite.mjs'
import { mkdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'
const out = resolve('build/b05-browser')
mkdirSync(out, { recursive: true })
const root = join(out, 'web')
process.env.VITE_ONLINE_ENABLED = 'true'
process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:54321'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_b05_fixture'
await build({ envDir: false, logLevel: 'error', build: { outDir: root, emptyOutDir: false } })
const actor = '51000000-0000-4000-8000-000000000001'
const map = '52000000-0000-4000-8000-000000000001'
const task = '53000000-0000-4000-8000-000000000001'
const home = 'http://localhost:3000/'
const db = await migratedDatabase()
await db.exec(`insert into auth.users(id) values ('${actor}');
select private.set_beta_admission('${actor}',true,'Test');
set role authenticated;
set request.jwt.claim.sub = '${actor}';
update public.profiles set display_name='River',handle='river_hill' where user_id=auth.uid();`)
await db.query("select public.create_map($1, '{}'::jsonb, gen_random_uuid())", [
  {
    id: map,
    title: 'Learning TypeScript',
    category: 'Tech',
    nodes: [
      {
        id: task,
        kind: 'Quest',
        title: 'Build a typed checklist',
        position: { x: 100, y: 10 },
        xp: 50,
        prompt: 'Create a checklist',
        steps: [],
      },
      {
        id: '53000000-0000-4000-8000-000000000002',
        kind: 'Phase',
        title: 'Foundations',
        position: { x: 100, y: 100 },
        xp: 30,
        prompt: 'Get started',
        steps: [{ id: '53000000-0000-4000-8000-000000000003', title: 'Set up a project' }],
      },
    ],
    edges: [],
  },
])
const browser = await chromium.launch({
  ...(process.env.B05_BROWSER
    ? { executablePath: process.env.B05_BROWSER }
    : process.platform === 'win32'
      ? { channel: 'msedge' }
      : { channel: 'chrome' }),
  headless: true,
  args: ['--disable-background-networking', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const errors = []
const user = {
  id: actor,
  role: 'authenticated',
  aud: 'authenticated',
  app_metadata: { provider: 'google' },
  user_metadata: {},
  created_at: new Date().toISOString(),
  is_anonymous: false,
}
const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 3600
const token = [
  encode({ alg: 'HS256', typ: 'JWT' }),
  encode({ exp, sub: actor, role: 'authenticated' }),
  encode('test'),
].join('.')
const endpoints = []
let denied = false
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
}
async function route(r) {
  const req = r.request(),
    url = new URL(req.url()),
    p = url.pathname
  try {
    if (url.origin === new URL(home).origin) {
      const file = resolve(root, '.' + (p === '/' ? '/index.html' : p))
      assert(file.startsWith(root + sep))
      return await r.fulfill({ path: file })
    }
    assert.equal(url.origin, 'http://127.0.0.1:54321')
    const headers = {
      ...cors,
      'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
    }
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers })
    endpoints.push(p)
    if (p === '/auth/v1/authorize') {
      assert.equal(url.searchParams.get('provider'), 'google')
      assert(url.searchParams.get('code_challenge'))
      assert.equal(url.searchParams.get('redirect_to'), home + '?online=callback')
      return r.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<script>location.replace("' + home + '?online=callback&code=b05-demo-code")</script>',
      })
    }
    if (p === '/auth/v1/token') {
      assert.equal(url.searchParams.get('grant_type'), 'pkce')
      assert(req.postDataJSON().code_verifier)
      return r.fulfill({
        headers,
        json: { access_token: token, refresh_token: 'fixture', token_type: 'bearer', expires_in: 3600, user },
      })
    }
    if (p === '/auth/v1/user') return r.fulfill({ headers, json: user })
    if (p === '/auth/v1/logout') {
      assert.equal(url.searchParams.get('scope'), 'local')
      return r.fulfill({ status: 204, headers })
    }
    assert.equal(req.headers().authorization, 'Bearer ' + token)
    if (denied) return r.fulfill({ headers, status: 403, json: { code: 'PT403', message: 'FORBIDDEN' } })
    const name = p.substring('/rest/v1/rpc/'.length)
    const keys = {
      bootstrap: [],
      purchase_item: ['p_item_id', 'p_request_id'],
      save_profile: ['p_expected_handle', 'p_expected_name', 'p_handle', 'p_name', 'p_request_id'],
      complete_task: ['p_map_id', 'p_task_id', 'p_expected_version', 'p_proof', 'p_request_id'],
      reopen_task: ['p_map_id', 'p_task_id', 'p_expected_version', 'p_request_id'],
      get_map: ['p_map_id'],
    }[name]
    assert(keys, 'Unexpected route ' + p)
    const args = req.postDataJSON()
    const query =
      'select public.' + name + '(' + keys.map((k, i) => k + ' => $' + (i + 1)).join(',') + ') as result'
    try {
      const { rows } = await db.query(
        query,
        keys.map((k) => args[k]),
      )
      return r.fulfill({ headers, json: rows[0].result })
    } catch (e) {
      if (e.message !== 'STALE_VERSION') throw e
      return r.fulfill({ headers, status: 409, json: { code: 'PT409', message: e.message } })
    }
  } catch (e) {
    errors.push(e.message.slice(0, 160))
    return r.abort()
  }
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const snap = (p, name) => p.screenshot({ path: join(out, name + '.png'), fullPage: true })
const keys = (p) =>
  p.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('questline.'))
      .sort()
      .map((k) => k + ':' + localStorage.getItem(k)),
  )
const sessions = []
async function open(width) {
  const c = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  await c.route('**/*', route)
  const p = await c.newPage()
  sessions.push(p)
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 180)))
  p.setDefaultTimeout(15000)
  return p
}
async function signIn(p) {
  await button(p, 'Continue with Google').click()
  await button(p, 'Edit profile').waitFor()
  assert.equal(p.url(), home + '?online=1')
}
try {
  const a = await open(1200)
  await a.goto(home)
  await button(a, 'Online profile').waitFor()
  assert.equal(endpoints.length, 0)
  await button(a, 'Explore the demo').click()
  await a.locator('.hud button').first().click()
  await button(a, 'Settings').click()
  await button(a, 'Online profile').waitFor()
  await a.waitForTimeout(650)
  // A complete independent local save is kept alongside demo for the entire online test.
  await a.evaluate(() => {
    const sample = JSON.parse(localStorage.getItem('questline.v5.8.demo'))
    sample.demo = false
    localStorage.setItem('questline.v5.8', JSON.stringify(sample))
  })
  const before = await keys(a)
  assert(before.some((k) => k.startsWith('questline.v5.8.demo:')))
  assert.equal(endpoints.length, 0)
  await button(a, 'Online profile').click()
  await button(a, 'Continue with Google').waitFor()
  await snap(a, 'Online')
  await signIn(a)
  await snap(a, 'Cloud-profile')
  const b = await open(390)
  await b.goto(home + '?online=1')
  await signIn(b)
  await a.getByLabel('Choose your cat').selectOption('Maple')
  await button(a, 'Equip Maple').click()
  await button(a, 'Equipped').waitFor()
  await button(b, 'Refresh').click()
  await b.locator('.online-cat [data-coat="Maple"]').waitFor()
  await button(b, '2D').click()
  await button(b, 'Sleeping').click()
  await b.locator('.online-cat [data-state="sleeping"][data-3d="off"] img[src^="data:image/svg"]').waitFor()
  await snap(b, 'Companion-phone')
  await button(a, 'Edit profile').click()
  await a.getByLabel('Display name').fill('River Moss')
  await button(a, 'Save profile').click()
  await a.getByRole('heading', { name: 'River Moss' }).waitFor()
  await button(b, 'Edit profile').click()
  await b.getByLabel('Display name').fill('Stale')
  await button(b, 'Save profile').click()
  await b
    .getByRole('alert')
    .getByText(/Another session/)
    .waitFor()
  await b.getByRole('heading', { name: 'River Moss' }).waitFor()
  console.log('Profile sign-in, two browsers, PKCE cleanup and stale edit passed')
  await a.getByText('Learning TypeScript').click()
  await button(a, 'Complete').first().click()
  await button(a, 'Reopen').waitFor()
  await b.reload()
  await b.getByText('Learning TypeScript').click()
  await button(b, 'Reopen').waitFor()
  await snap(b, 'Mobile-roadmap')
  assert(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(b, 'Reopen').click()
  await b.getByText(/0 of 2 complete/).waitFor()
  await button(a, 'Refresh').click()
  await a.getByText(/0 of 2 complete/).waitFor()
  assert.deepEqual(await keys(a), before)
  assert.deepEqual(await keys(b), [])
  await button(a, 'Sign out').click()
  await button(a, 'Continue with Google').waitFor()
  await a.reload()
  await button(a, 'Continue with Google').waitFor()
  assert.deepEqual(await keys(a), before)
  await button(b, 'Refresh').click()
  await button(b, 'Sign out').waitFor()
  denied = true
  await b.reload()
  await b.getByText('Approval needed').waitFor()
  assert.equal(await b.getByText('River Moss').count(), 0)
  await b.getByRole('link', { name: 'Back to local app' }).click()
  await button(b, 'Explore the demo').waitFor()
  await b.goto(home + '?online=callback&error=access_denied&error_description=discard')
  await b
    .getByRole('alert')
    .getByText(/cancelled/)
    .waitFor()
  assert.equal(b.url(), home + '?online=1')
  console.log(
    'Mobile completion and undo, refresh, local sign-out, denial, untouched local and demo data passed',
  )
  assert.deepEqual(errors, [])
  console.log('B05 browser checks passed. Screenshots saved to build/b05-browser.')
} catch (e) {
  console.error(e.message.slice(0, 380), errors.slice(0, 3), endpoints.slice(-8))
  for (const [i, p] of sessions.entries()) {
    await snap(p, 'Failed' + i).catch(() => {})
    console.error((await p.locator('body').innerText()).slice(0, 220))
  }
  process.exitCode = 1
} finally {
  await browser.close()
  await db.close()
}
