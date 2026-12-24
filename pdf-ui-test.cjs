// Exercise the real preview components, store and Studio history in an isolated DOM.
// File parsing is covered separately in pdf-test.mjs.
const assert = require('node:assert/strict')
const { JSDOM } = require('jsdom')
const es = require('esbuild')
const { window } = new JSDOM('<div id="root"></div>', {
  url: 'https://questline.test/',
  pretendToBeVisual: true,
})
global.window = window
global.indexedDB = require('fake-indexeddb').indexedDB
for (const k of [
  'document',
  'MutationObserver',
  'localStorage',
  'location',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
])
  global[k] = window[k]
global.ResizeObserver = class {
  observe() {}
  disconnect() {}
}
window.HTMLElement.prototype.scrollTo = function () {}
window.HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '')
}
global.IS_REACT_ACT_ENVIRONMENT = true
const { act, createElement } = require('react')
const { createRoot } = require('react-dom/client')
const source = es.buildSync({
  stdin: {
    contents: [
      "export {verifyDaily} from './daily.test'",
      "export {verifyStudio} from './studio.test'",
      "export {verifySeason} from './season.test'",
      "export {verifyProductivity} from './productivity.test'",
      "export {verifyStability} from './stability.test'",
      "export {Workspace} from './src/pdf/Preview'",
      "export {useGame,active} from './src/store/useGameStore'",
      "export {studioStep} from './src/store/history'",
      "export {parse,blueprint,team} from './src/world'",
      "export {tasks} from './src/components/map/tasks'",
      "export {NodeInspector} from './src/components/roadmap/NodeInspector'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  jsx: 'automatic',
  format: 'cjs',
  platform: 'node',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*', 'pdfjs-dist/*'],
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text
const mod = {}
new Function('module', 'require', source)(mod, (name) =>
  name.startsWith('pdfjs-dist/') ? '' : require(name),
)
const { Workspace, useGame, active, parse, blueprint, tasks, NodeInspector, studioStep } = mod.exports
const state = () => useGame.getState()
// Exercise importing into an existing profile. First-run imports are tested separately.
state().addJourney(parse('# Existing roadmap\n## Phase\n- Study'),mod.exports.team())
const map = () => active(state().game)
const doc = {
  filename: 'Running.pdf',
  meta: '',
  pages: [
    {
      page: 1,
      W: 600,
      H: 800,
      url: 'about:blank',
      lines: ['Week 1', '- Walk', '- Run', 'Week 2', '- Stretch'].map((text, i) => ({
        text,
        x: 40,
        y: 42 + 34 * i,
        w: 70,
        h: 12,
      })),
    },
  ],
}
const root = createRoot(document.getElementById('root'))
const all = (s) => [...document.querySelectorAll(s)]
const button = (title) =>
  all('button').find((b) => b.getAttribute('aria-label') === title || b.textContent.trim() === title)
async function press(label) {
  const b = button(label)
  assert(b && !b.disabled, 'Expected active button ' + label)
  await act(async () => b.click())
}
async function start() {
  const original = map().id
  const savedCount = state().game.maps.length
  await act(async () =>
    root.render(createElement(Workspace, { doc, exit: () => {}, replace: () => {} })),
  )
  assert.equal(all('.pdf-phase').length, 2)
  assert.equal(all('.pdf-tasks>div').length, 2)
  assert.equal(all('.pdf-marker').length, 1)
  await press('Add phase')
  await press('Close')
  assert.equal(all('.pdf-phase').length, 2)
  await press('Add quest')
  await press('Close')
  assert.equal(all('.pdf-tasks>div').length, 2)
  await press('Edit Walk')
  const input = document.querySelector('dialog input')
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      input,
      'Walk outdoors',
    )
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await press('Save')
  assert(button('Walk outdoors'))
  await press('Undo')
  assert(button('Walk'))
  await press('Redo')
  assert(button('Walk outdoors'))
  await act(async () =>
    document.querySelector('.pdf-wire').dispatchEvent(new window.MouseEvent('click', { bubbles: true })),
  )
  assert.equal(all('.pdf-wire').length, 0)
  await press('Undo')
  assert.equal(all('.pdf-wire').length, 1)
  await press('Edit Run')
  await press('Remove quest')
  assert(!button('Run'))
  await press('Undo')
  assert(button('Run'))
  assert.equal(map().id, original)
  await press('Open in Studio')
  assert.equal(map().id,original)
  assert(button('Import as shown'))
  await press('Close')
  await press('Cancel')
  assert(button('Discard edits'))
  await press('Keep editing')
  assert.equal(map().id,original)
  await press('Open in Studio')
  await press('Import as shown')
  assert.equal(state().page, 'Studio')
  assert.equal(state().game.maps.length, savedCount + 1)
  assert.equal(state().game.squad.mode, 'Solo')
  assert.notEqual(map().id, original)
  assert.equal(JSON.parse(localStorage.getItem('questline.v5.8')).maps.at(-1).id, map().id)
  const m = map(),
    q = tasks(m, m.nodes[0]),
    next = m.nodes.find((n) => n.title === 'Week 2')
  assert.equal(q[0].title, 'Walk outdoors')
  const roundTrip = parse(JSON.stringify(blueprint(m)), {fromPdf:true})
  assert.deepEqual(
    roundTrip.nodes.map((n) => n.title),
    m.nodes.map((n) => n.title),
  )
  assert.equal(roundTrip.nodes[1].source.page, 1)
  assert.equal(roundTrip.imported, true)
  assert.equal(roundTrip.nodes[1].unscheduled, true)
  await act(async () => root.render(createElement(NodeInspector)))
  assert(document.body.textContent.includes('Phase quests'))
  await act(async () => state().set({ selected: q[0].id }))
  assert(document.body.textContent.includes('Deadline'))
  await act(async () => state().set({ page: 'Map', selected: '' }))
  const xp = state().game.xp
  await act(async () => state().finish(q[0].id))
  assert.equal(map().current, m.current)
  await act(async () => state().finish(q[1].id))
  assert.equal(map().current, next.id)
  await act(async () => state().finish(q[1].id))
  assert.equal(map().current, m.current)
  await act(async () => state().finish(q[0].id))
  assert.equal(state().game.xp, xp)
  await act(async () => state().set({ page: 'Studio', selected: q[0].id }))
  await act(async () => state().patch(q[0].id, { challenge: true }))
  assert.equal(parse(JSON.stringify(blueprint(map()))).nodes[1].challenge, true)
  await act(async () => state().set({ page: 'Map', selected: '' }))
  await act(async () => state().finish(q[0].id))
  assert.equal(state().dialog, 'proof')
  assert(!map().nodes[1].done)
  await act(async () =>
    state().finish(q[0].id, {
      name: 'You',
      title: 'Walk outdoors',
      detail: 'Walked on the path',
      respect: 0,
    }),
  )
  assert(map().nodes[1].done)
  assert.equal(state().game.proofs[0].title, 'Walk outdoors')
  await act(async () => root.unmount())
  console.log(
    'PDF preview edits, cancel, undo/redo, disconnection, Studio, JSON, save, XP and cat reversal passed',
  )
}
start()
  .then(mod.exports.verifyStability)
  .then(mod.exports.verifySeason)
  .then(mod.exports.verifyDaily)
  .then(mod.exports.verifyProductivity)
  .then(mod.exports.verifyStudio)
  .then(() => {
    window.close()
    process.exit(0)
  })
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
