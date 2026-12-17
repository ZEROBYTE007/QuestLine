import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { buildSync } from 'esbuild'
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs'
import { extractPage } from '../src/pdf/extract.js'
import { draftFrom, roadmap } from '../src/pdf/model.js'
import { samplePdf } from '../src/pdf/sample.js'
import { migratedDatabase, runTap } from './pglite.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

// The real B01 split and join, bundled the same way as backend.test.cjs.
const bundle = buildSync({
  stdin: {
    contents: [
      "export {identifySteps, splitMap, joinMap} from './src/backend/graph'",
      "export {build} from './src/data/mockData'",
    ].join('\n'),
    resolveDir: root,
  },
  platform: 'node', bundle: true, format: 'cjs', write: false,
}).outputFiles[0].text
const loaded = { exports: {} }
new Function('module', 'exports', 'require', bundle)(loaded, loaded.exports, createRequire(import.meta.url))
const { identifySteps, splitMap, joinMap, build } = loaded.exports

test('B03 shares one graph per map and keeps progress private in PostgreSQL', async t => {
  const db = await migratedDatabase()
  try {
    await runTap(db, './tests/database/b03.test.sql', t)
  } finally {
    await db.close()
  }
})

// Read the app's sample syllabus with the same PDF.js pipeline the importer uses.
async function sampleRoadmap() {
  const file = samplePdf()
  const job = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    useSystemFonts: true,
    isEvalSupported: false,
    standardFontDataUrl: root.replaceAll('\\', '/') + 'node_modules/pdfjs-dist/standard_fonts/',
  })
  try {
    const doc = await job.promise
    const pages = []
    for (let i = 1; i <= doc.numPages; i++)
      pages.push(await extractPage(pdf, await doc.getPage(i), createCanvas(1, 1), i))
    return roadmap(draftFrom(pages, file.name, (await doc.getMetadata()).info.Title))
  } finally {
    await job.destroy()
  }
}

const A = '40000000-0000-4000-8000-000000000001'
const B = '40000000-0000-4000-8000-000000000002'

// One transaction per call, as PostgREST runs each request.
async function call(db, user, sql, params) {
  return db.transaction(async tx => {
    await tx.exec("set local role authenticated; select set_config('request.jwt.claim.sub', '" + user + "', true)")
    const { rows } = await tx.query(sql, params)
    return rows[0].result
  })
}
const createMap = (db, user, graph, state) => call(db, user,
  'select public.create_map($1::jsonb, $2::jsonb, gen_random_uuid()) as result',
  [JSON.stringify(graph), JSON.stringify(state)])
const saveGraph = (db, user, graph) => call(db, user,
  'select public.save_graph($1::uuid, $2::bigint, $3::jsonb, gen_random_uuid()) as result',
  [graph.id, graph.revision, JSON.stringify(graph)])
const getMap = (db, user, id) => call(db, user, 'select public.get_map($1::uuid) as result', [id])

// get_map returns every field in canonical form. The client omits empty ones.
const canonical = graph => JSON.parse(JSON.stringify({
  id: graph.id, title: graph.title, category: graph.category, level: graph.level,
  hours: graph.hours, days: graph.days,
  nodes: graph.nodes.map(n => ({
    id: n.id, kind: n.kind, title: n.title, position: n.position, mobile: n.mobile, xp: n.xp,
    prompt: n.prompt ?? '', level: n.level, resource: n.resource || undefined,
    resources: n.resources ?? [], optional: !!n.optional, challenge: !!n.challenge,
    proofType: n.proofType, steps: n.steps,
  })),
  edges: graph.edges.map(({ source, target, sourceHandle, targetHandle }) =>
    ({ source, target, sourceHandle, targetHandle })),
}))

test('B03 round-trips a PDF roadmap and keeps phase-step IDs through a reorder', async () => {
  const db = await migratedDatabase()
  try {
    await db.exec(`
      insert into auth.users (id) values ('${A}'), ('${B}');
      select private.set_beta_admission('${A}', true, 'B03 round trip A');
      select private.set_beta_admission('${B}', true, 'B03 round trip B');`)

    // The confirmed PDF roadmap: content goes to the graph, notes and sources stay private.
    const imported = identifySteps(await sampleRoadmap())
    assert.ok(imported.nodes.some(n => n.notes), 'the sample should carry private notes')
    const { graph, progress } = splitMap(imported, A)
    const created = await createMap(db, A, graph, progress.state)
    assert.equal(created.revision, 1)
    // The importer then saves each private note and PDF excerpt as the player's own plan.
    const plans = progress.nodes.filter(n => n.notes || n.source)
    assert.ok(plans.length > 0, 'the sample should carry private notes')
    await call(db, A, `insert into public.task_plans (map_id, target_id, notes, source)
      select $1::uuid, (p->>'id')::uuid, coalesce(p->>'notes', ''), p->'source'
      from jsonb_array_elements($2::jsonb) p returning 1 as result`,
      [graph.id, JSON.stringify(plans)])
    const stored = await getMap(db, A, graph.id)
    assert.deepEqual(canonical(stored.graph), canonical(graph))
    assert.equal(stored.progress.state.pdfName, imported.pdfName)
    assert.equal(stored.progress.state.imported, true)
    for (const edge of graph.edges) {
      const match = stored.graph.edges.find(e => e.source === edge.source && e.target === edge.target)
      assert.equal(created.edgeIds[edge.id], match.id)
    }
    for (const node of stored.graph.nodes) {
      assert.ok(!('notes' in node) && !('source' in node), 'private notes or PDF excerpts reached the graph')
    }
    for (const plan of plans) {
      const saved = stored.progress.nodes.find(n => n.id === plan.id)
      assert.equal(saved.notes ?? '', plan.notes ?? '')
      assert.deepEqual(saved.source, plan.source)
    }
    // B01 can rebuild a playable map from the server's shape without losing content.
    const rebuilt = splitMap(joinMap(stored.graph, stored.progress), A)
    assert.deepEqual(canonical(rebuilt.graph), canonical(stored.graph))

    // A template map has playable phase steps. B completes one, then A reorders them.
    const template = splitMap(identifySteps(build('Full-Stack Backend Engineer')), A).graph
    await createMap(db, A, template, {})
    await db.exec(`select private.add_map_member('${template.id}', '${B}', 'player')`)
    const phase = template.nodes.find(n => n.kind === 'Phase' && n.steps.length === 3)
    const [first, second, third] = phase.steps
    await db.exec(`insert into public.task_progress (user_id, map_id, task_id, done, completed_at)
      values ('${B}', '${template.id}', '${first.id}', true, now())`)
    const before = await getMap(db, A, template.id)
    phase.steps = [{ ...third, title: third.title + ' again' }, first, second]
    const saved = await saveGraph(db, A, { ...before.graph, nodes: before.graph.nodes.map(n => n.id === phase.id ? phase : n) })
    assert.equal(saved.revision, 2)

    const viewB = await getMap(db, B, template.id)
    const nodeB = viewB.graph.nodes.find(n => n.id === phase.id)
    assert.deepEqual(nodeB.steps.map(s => s.id), [third.id, first.id, second.id])
    assert.equal(nodeB.steps[0].title, third.title + ' again')
    const stepsB = viewB.progress.nodes.find(n => n.id === phase.id).steps
    assert.deepEqual(stepsB.map(s => s.checked), [false, true, false])
    const mapB = joinMap(viewB.graph, viewB.progress)
    assert.deepEqual(mapB.nodes.find(n => n.id === phase.id).checked, [false, true, false])
    const stepsA = (await getMap(db, A, template.id)).progress.nodes.find(n => n.id === phase.id).steps
    assert.ok(stepsA.every(s => !s.checked), "B's completion appeared on A's map")
  } finally {
    await db.close()
  }
})
