// Run the bundled app in an isolated DOM. Layout and audio need separate browser verification.
const { JSDOM, VirtualConsole } = require('jsdom'),
  { readFileSync } = require('node:fs'),
  assert = require('node:assert/strict')
const html = readFileSync(process.argv.includes('--preview') ? 'build/Questline-Companions.html' : 'dist/Questline-V5.8.html', 'utf-8')
assert.ok(html.match(/\.ql-menu/) && html.includes('map-search'))
assert(!/<(?:script|link)\b[^>]*(?:src|href)=["'](?!data:)/i.test(html.split('<script>')[0]))
assert(!/<script\s+[^>]*src=/i.test(html.slice(0,html.indexOf('<script>')+8)))
assert(html.includes('Watercolor-syllabus.pdf')&&html.includes('PDFWorker'))
const problems = []
const out = new VirtualConsole()
out.on('jsdomError', (ex) => {
  if (!/CSS stylesheet|canvas|Not implemented: HTMLMedia/.test(ex.message))
    problems.push(String(ex.detail?.stack || ex.message).slice(0, 340))
})
out.on('error', (...a) => problems.push(String(a[0]?.stack || a[0]).slice(0, 260)))
const dom = new JSDOM(html.replace(/<style>[\s\S]*?<\/style>/, ''), {
  runScripts: 'dangerously',
  url: 'https://questline.test/',
  pretendToBeVisual: true,
  virtualConsole: out,
  beforeParse(w) {
    for (const key of [
      'structuredClone',
      'TextEncoder',
      'TextDecoder',
      'Response',
      'Request',
      'ReadableStream',
      'WritableStream',
      'TransformStream',
      'MessageChannel',
      'URLSearchParams',
      'AbortController',
    ])
      w[key] = global[key]
    w.indexedDB = require('fake-indexeddb').indexedDB
    w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    w.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    w.HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
    w.scrollTo =
      w.HTMLElement.prototype.scrollIntoView =
      w.HTMLElement.prototype.scrollTo =
        function () {}
    w.HTMLCanvasElement.prototype.getContext = () => null
    w.URL.createObjectURL = () => 'blob:stub'
    w.URL.revokeObjectURL = () => {}
    w.DOMMatrixReadOnly = class {
      constructor() {
        this.m22 = 1
      }
    }
  },
})
const w = dom.window,
  d = w.document,
  wait = (ms = 90) => new Promise((resolve) => setTimeout(resolve, ms))
function query(s) {
  const el = d.querySelector(s)
  assert.ok(el, 'Missing ' + s + ' on ' + d.body.textContent?.slice(0, 40))
  return el
}
async function click(s) {
  query(s).click()
  await wait()
}
async function run() {
  await wait(330)
  assert.equal(d.title, 'Questline V5.8')
  assert.match(query('.first-intro').textContent, /Restore backup/)
  assert.equal(d.documentElement.dataset.theme, 'Light')
  assert.equal(d.documentElement.dataset.accent, 'Black')
  await click('.first-intro > .outline-btn')
  await click('header nav button[title="Progress and settings"]')
  await click('.gear')
  const appearance = Array.from(d.querySelectorAll('button')).find(button => button.textContent.trim() === 'Appearance')
  assert.ok(appearance)
  appearance.click()
  await wait()
  await click('input[name="theme"][value="Dark"]')
  assert.equal(d.documentElement.dataset.theme, 'Dark')
  assert.equal(d.documentElement.dataset.accent, 'White')
  assert.ok(query('input[name="accent"][value="White"]').checked)
  await click('button[aria-label="Close settings"]')
  await click('header nav button[title="View your journey"]')
  assert.ok(query('.meter'))
  await click('.demo button[aria-expanded]')
  assert.equal(d.querySelector('.season-hub'), null)
  const jump = Array.from(d.querySelectorAll('.demo button')).find(button => button.textContent === 'Jump to day 90')
  assert.ok(jump)
  jump.click()
  await wait()
  assert.match(query('.season-final').textContent, /Your final day/)
  await click('.season-final button:first-child')
  assert.equal(d.querySelector('.season-hub'), null)
  await click('.hud-rank')
  assert.match(query('.season-hub').textContent, /8,500 lifetime XP/)
  await click('.season-main .ql-segments button:nth-child(2)')
  assert.equal(d.querySelectorAll('.ladder-line code').length, 20)
  assert.match(query('.season-ladder').textContent, /36,000/)
  await click('dialog .close')
  await click('header nav button[title="30-day challenges"]')
  await click('.dc-categories button:nth-child(3)')
  await click('.dc form .dc-pair button')
  await click('.dc form button[type=submit]')
  assert.equal(query('.dc-heading h1').textContent, 'Learn Python')
  assert.equal(query('.dc-date span').textContent, 'Day 1 of 30')
  const firstDate = query('.dc-date strong').textContent
  await click('.dc-task')
  assert.equal(query('.dc-task').getAttribute('aria-checked'), 'true')
  assert.equal(d.querySelectorAll('.dc-segments [data-filled=true]').length, 1)
  await click('.dc-grid button:nth-child(2)')
  assert.equal(query('.dc-date span').textContent, 'Day 2 of 30')
  assert.notEqual(query('.dc-date strong').textContent, firstDate)
  assert.equal(d.querySelectorAll('.dc-segments [data-filled=true]').length, 0)
  assert.equal(query('.dc-task').disabled, true)
  await click('.dc-edit button')
  await click('.dc-editor .dc-field button')
  await click('.dc-actions button.black')
  assert.equal(d.querySelectorAll('.dc-task').length, 1)
  await click('.dc-tabs button:first-child')
  assert.equal(d.querySelectorAll('.dc-task').length, 2)
  await click('header nav button[title="Edit your roadmap"]')
  // Exercise the packaged editor, including cancellation and reversible edits.
  const tool=name=>'.studio-bar [aria-label="'+name+'"]'
  await click(tool('Add Phase'))
  assert.equal(query('.properties input').value,'New Phase')
  await click(tool('Add Quest'))
  assert.equal(query('.properties input').value,'New Quest')
  assert.match(query('[aria-label="Move to phase"]').textContent,/New Phase/)
  await click('.q-link button')
  assert.match(query('.q-confirm').textContent,/Disconnect nodes/)
  await click('.q-confirm .black')
  assert.match(query('.studio-warning').textContent,/Disconnected/)
  await click(tool('Undo'))
  assert.ok(query('.q-link'))
  await click('.q-edit .outline-btn')
  assert.match(query('.q-confirm').textContent,/Delete node/)
  await click('.q-confirm .outline-btn')
  assert.equal(query('.properties input').value,'New Quest')
  await click(tool('Undo'))
  await click(tool('Redo'))
  assert.match(query('.studio-outline').textContent,/New Quest/)
  await click(tool('Undo'))
  await click(tool('Undo'))
  assert(!query('.studio-outline').textContent.includes('New Phase'))
  await click(tool('Import PDF'))
  assert.match(query('.pdf-start').textContent,/Try sample PDF/)
  await click('.pdf-start .box > button:last-child')
  await click('.switch-map')
  assert.equal(query('[role=listbox]').parentElement, d.body)
  assert.ok(query('.ql-menu [aria-selected=true] svg'))
  await click('.ql-menu [data-action=true]')
  assert.match(query('dialog[open]').textContent, /Manage roadmaps/)
  await click('dialog .close')
  await click('.map-search')
  assert.ok(query('dialog .ql-results button'))
  await click('dialog .ql-results button')
  await click('.hud button[title="Open Today"]')
  assert.match(query('.ql-today').textContent, /Unscheduled/)
  await click('.ql-today .outline-btn')
  await click('.ql-focus .ql-choice')
  assert.equal(query('.ql-menu').parentElement.tagName, 'DIALOG')
  await click('.ql-menu [role=option]')
  await click('.ql-focus .black')
  assert.match(query('.mini-clock').textContent, /2[45]:/)
  assert.equal(d.querySelectorAll('select').length, 0)
  assert.deepEqual(problems, [])
  console.log(
    'Standalone DOM smoke passed: welcome, dark demo, day 90, season recap, ranks, daily challenge creation and editing, Studio creation, disconnect, cancel, undo/redo, PDF entry, themed switcher, manage, search, Today, nested focus list and running timer',
  )
}
run()
  .then(() => {
    w.close()
    process.exit(0)
  })
  .catch((e) => {
    console.log(
      String(e.stack).slice(0, 370),
      problems.slice(0, 4),
      d.getElementById('root')?.textContent.slice(0, 230),
    )
    w.close()
    process.exit(1)
  })
