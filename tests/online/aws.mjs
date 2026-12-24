// Offline browser checks for the actual AWS build. All HTTP requests are intercepted.
// No AWS credentials, real users, mail delivery or running Docker stack required.
import assert from 'node:assert/strict'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import { build } from 'vite'

const root = resolve('build/aws-browser')
const home = 'http://localhost:3000/'
const claim = { 'https://amplifygen3.aws/claims/apikey_type': 'publishable' }
process.env.AMPLIFY_BACKEND_URL = 'https://fixture.backend.amplify.app'
process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'fixture.' + Buffer.from(JSON.stringify(claim)).toString('base64url') + '.fixture'
await build({ envDir: false, logLevel: 'error', build: { outDir: root, emptyOutDir: true } })
const browser = await chromium.launch({
  ...(process.env.B05_BROWSER ? { executablePath: process.env.B05_BROWSER }
    : { channel: process.platform === 'win32' ? 'msedge' : 'chrome' }),
  headless: true,
  args: ['--disable-background-networking', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext({ serviceWorkers: 'block', colorScheme: 'dark', reducedMotion: 'reduce' })
  const unexpected = []
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== new URL(home).origin || route.request().method() !== 'GET') {
      unexpected.push(url.origin + url.pathname)
      return route.abort()
    }
    const file = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    assert.ok(file.startsWith(root + sep))
    return route.fulfill({ path: file })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => unexpected.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const fits = async label => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(overflow <= 1, label + ' overflows by ' + overflow + 'px')
  }
  await page.goto(home)
  await button('Online profile').waitFor()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'Light')
  assert.equal(await page.locator('html').getAttribute('data-accent'), 'Black')
  await button('Online profile').click()
  await page.getByRole('textbox', { name: 'Email address' }).waitFor()
  await button('Send sign-in code').click()
  assert.ok(await page.locator('input[type=email]:invalid').count())
  await fits('Desktop online profile')
  await page.setViewportSize({width: 360, height: 800})
  await fits('Mobile online profile')
  await page.getByRole('link', { name: 'Back to local app' }).click()
  await page.setViewportSize({width: 1366, height: 900})
  await button('Explore the demo').click()
  await page.locator('header nav button[title="Progress and settings"]').click()
  await page.locator('.gear').click()
  await button('Appearance').click()
  const choose = value => page.locator('label.choice').filter({ has: page.locator('input[value="' + value + '"]') }).click()
  await choose('System')
  await page.locator('html[data-theme=Dark][data-accent=White]').waitFor()
  await page.emulateMedia({colorScheme: 'light'})
  await page.locator('html[data-theme=Light][data-accent=Black]').waitFor()
  await choose('Sage')
  await choose('Dark')
  await page.locator('html[data-theme=Dark][data-accent=Sage]').waitFor()
  await choose('White')
  await page.locator('html[data-accent=White]').waitFor()
  await button('Close settings').click()
  await page.locator('header nav button[title="30-day challenges"]').click()
  await button('Tech').click()
  await button('Use example').click()
  await button('Start challenge').click()
  assert.equal(await page.locator('.dc-date small').textContent(), 'Tech')
  await page.getByRole('checkbox', { name: 'Read a lesson' }).click()
  await page.locator('.dc-segments [data-filled=true]').waitFor()
  await page.locator('.dc-grid button').nth(1).click()
  assert.equal(await page.locator('.dc-date span').textContent(), 'Day 2 of 30')
  assert.equal(await page.locator('.dc-segments [data-filled=true]').count(), 0)
  assert.ok(await page.getByRole('checkbox', { name: 'Read a lesson' }).isDisabled())
  await button('Today').click()
  assert.ok(await page.getByRole('checkbox', { name: 'Read a lesson' }).isChecked())
  for (const width of [1366, 820, 390, 320]) {
    await page.setViewportSize({width, height: 860})
    await fits('Daily at ' + width)
    const title = await page.locator('.dc-context > span').boundingBox()
    const add = await button('New challenge').boundingBox()
    assert.ok(title.x + title.width <= add.x || title.y + title.height <= add.y, 'Daily toolbar overlaps at ' + width)
  }
  await button('New challenge').click()
  await button('Custom').click()
  await page.getByLabel('Custom category').fill('Personal')
  await page.getByLabel('Challenge name').fill('Learn Python')
  await button('Use example').click()
  await button('Start challenge').click()
  await page.getByRole('heading', { name: 'Learn Python', level: 1 }).waitFor()
  assert.equal(await page.locator('.dc-date small').textContent(), 'Personal')
  await fits('Daily with two challenges on mobile')
  await page.getByRole('combobox', { name: 'Choose challenge' }).click()
  await page.getByRole('option', { name: /Learn Python · Tech/ }).click()
  assert.ok(await page.getByRole('checkbox', { name: 'Read a lesson' }).isChecked())
  assert.deepEqual(unexpected, [])
  console.log('AWS browser passed offline. Verified signed-out routing, validation, adaptive accents, Daily and responsive layout.')
} finally {
  await browser.close()
}
