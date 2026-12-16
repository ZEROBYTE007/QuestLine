import assert from 'node:assert/strict'
import fs from 'node:fs'
import { samplePdf } from './src/pdf/sample.js'
import { basename } from 'node:path'
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs'
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import { readWithEngine } from './src/pdf/reader.js'
import { createCanvas } from '@napi-rs/canvas'
import { extractPage } from './src/pdf/extract.js'
import { draftFrom, roadmap, task, phase, safeUrl, count } from './src/pdf/model.js'

// A small PDF fixture builder. Reverse the stream order so tests rely on the printed coordinates.
function documentBytes(pages, drawing='', annotation='') {
  const entries = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' +
      pages.length +
      ' /Kids [' +
      pages.map((_, i) => 4 + 2 * i + ' 0 R').join(' ') +
      '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  for (const lines of pages) {
    const stream = drawing + lines
      .map(
        ([line, size = 12, x = 48, row], i) =>
          'BT /F1 ' +
          size +
          ' Tf ' +
          x +
          ' ' +
          (738 - 32 * (row ?? i)) +
          ' Td (' +
          line.replace(/[\\()]/g, '\\$&') +
          ') Tj ET\n',
      )
      .reverse()
      .join('')
    entries.push(
      '<< /Type /Page /Parent 2 0 R '+annotation+' /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
        (entries.length + 2) +
        ' 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
    )
  }
  let out = '%PDF-1.4\n',
    xref = 'xref\n0 ' + (entries.length + 1) + '\n0000000000 65535 f \n'
  for (const [i, entry] of entries.entries()) {
    xref += String(out.length).padStart(10, '0') + ' 00000 n \n'
    out += i + 1 + ' 0 obj\n' + entry + '\nendobj\n'
  }
  return new TextEncoder().encode(
    out +
      xref +
      'trailer\n<< /Root 1 0 R /Size ' +
      (entries.length + 1) +
      ' >>\nstartxref\n' +
      out.length +
      '\n%%EOF\n',
  )
}
async function read(bytes, filename) {
  const job = pdf.getDocument({
    data: bytes,
    useSystemFonts: true,
    isEvalSupported: false,
    standardFontDataUrl:
      process.cwd().replaceAll('\\', '/') + '/node_modules/pdfjs-dist/standard_fonts/',
  })
  try {
    const doc = await job.promise,
      pages = []
    for (let i = 1; i <= doc.numPages; i++)
      pages.push(await extractPage(pdf, await doc.getPage(i), createCanvas(1, 1), i))
    const draft = draftFrom(pages, filename, (await doc.getMetadata()).info.Title)
    return { draft, pages }
  } finally {
    await job.destroy()
  }
}
const example = documentBytes([
  [
    ['Watercolor painting', 24],
    ['Module 1 - Paper', 17],
    ['- Choose a brush'],
    ['- Wash it', 12, 80],
    ['- Paint a line', 12, 80],
    ['https://example.org/lesson'],
    ['Deadline: 2027-05-03'],
    ['- Try wet paper'],
  ],
  [
    ['Module 2 - Color', 17],
    ['- Mix blue and yellow'],
    ['- Optional: Mix violet'],
    ['- Repeat'],
    ['- Repeat'],
    ['Page 2 of 2'],
  ],
  [],
])

// Test the reader's worker protocol with paired message ports and a native test canvas.
function runReader(file, signal = new AbortController().signal) {
  return readWithEngine(
    file,
    signal,
    () => {},
    async () => pdf,
    () => {
      const { port1, port2 } = new MessageChannel()
      WorkerMessageHandler.initializeFromPort(port2)
      return {
        worker: port1,
        close: () => {
          port1.close()
          port2.close()
        },
      }
    },
    () => createCanvas(1, 1),
  )
}
const sourceDoc = await runReader(new File([example], 'painting.pdf'))
assert.equal(sourceDoc.pages.length, 3)
const cancelActive = new AbortController()
const activeRead = runReader(new File([example], 'cancel-during-read.pdf'), cancelActive.signal)
setTimeout(() => cancelActive.abort(), 0)
await assert.rejects(activeRead, { name: 'AbortError' })
assert.ok(sourceDoc.pages[0].url.startsWith('blob:'))
sourceDoc.release()
await assert.rejects(runReader({ size: 26 * 1024 * 1024 }), /25 MB/)
await assert.rejects(runReader(new File(['invalid'], 'bad.pdf')), /PDF header/)
await assert.rejects(runReader(new File([documentBytes([[]])], 'image-only.pdf')), /OCR/)
await assert.rejects(
  runReader(new File([documentBytes(Array.from({ length: 61 }, () => []))], 'long.pdf')),
  /60 pages/,
)
await assert.rejects(runReader(new File([example], 'cancel.pdf'), AbortSignal.abort()), {
  name: 'AbortError',
})
console.log(
  'Reader passed local page rendering, worker protocol, cancellation, invalid, empty, oversized and long PDFs',
)
const { draft: d, pages } = await read(example, 'guide.pdf')
assert.equal(d.title, 'Watercolor painting')
assert.equal(d.category, 'Creative')
assert.deepEqual(d.empty, [3])
assert.equal(d.phases.length, 2)
assert.equal(d.phases[0].quests.length, 2)
const brush = d.phases[0].quests[0]
assert.equal(brush.title, 'Choose a brush')
assert.deepEqual(brush.steps, ['Wash it', 'Paint a line'])
assert.equal(brush.resource, 'https://example.org/lesson')
assert.equal(brush.deadline, '2027-05-03')
assert.equal(d.phases[1].quests[1].optional, true)
assert.equal(d.phases[1].quests[3].title, 'Repeat')
assert.equal(d.phases[1].quests[3].source.page, 2)
assert.equal(draftFrom(pages, 'guide.pdf', '', 'list').phases[0].quests.length, 13)
assert.equal(safeUrl('javascript:alert(1)'), '')
assert.equal(safeUrl('data:text/plain,hi'), '')
assert.equal(safeUrl('https://example.org/'), 'https://example.org/')
assert.throws(() => roadmap({ ...d, phases: [] }), /at least one phase/)
assert.throws(() => roadmap({ ...d, phases: Array.from({ length: 151 }, () => phase('a')) }), /300/)
assert.throws(
  () => roadmap({ ...d, phases: [{ ...phase('ok'), quests: [task(' ')] }] }),
  /needs a title/,
)
for (const [filename, category, lines] of [
  [
    'running.pdf',
    'Fitness',
    [['Week 1'], ['- Walk 5 minutes'], ['- Run 1 minute'], ['Week 2'], ['- Run 2 minutes']],
  ],
  ['music.pdf', 'Creative', [['SCALES'], ['1. Major'], ['2. Minor'], ['RHYTHM'], ['- Count the beats']]],
  [
    'history.pdf',
    'Academics',
    [['1. Ancient history'], ['- Collect sources'], ['2. Modern history'], ['- Read a primary source']],
  ],
  ['project.pdf', 'Academics', [['Choose a location'], ['Invite the team'], ['Book transportation']]],
]) {
  const { draft } = await read(documentBytes([lines]), filename)
  assert.equal(draft.category, category)
  assert.equal(
    draft.phases.length,
    filename === 'project.pdf' ? 1 : 2,
    filename + ' ' + draft.phases.map((t) => t.title),
  )
  assert.equal(roadmap(draft).nodes.length, lines.length + Number(filename === 'project.pdf'))
}
const { draft: table } = await read(
  documentBytes([
    [
      ['Dance training', 20],
      ['Week', 12, 44, 1],
      ['Activity', 12, 180, 1],
      ['Deadline', 12, 390, 1],
      ['One', 12, 44, 2],
      ['Warm up', 12, 180, 2],
      ['2027-01-10', 12, 390, 2],
      ['One', 12, 44, 3],
      ['Footwork', 12, 180, 3],
      ['2027-01-11', 12, 390, 3],
      ['Two', 12, 44, 4],
      ['Rehearsal', 12, 180, 4],
      ['2027-01-12', 12, 390, 4],
    ],
  ]),
  'timetable.pdf',
)
assert.equal(table.phases.length, 2)
assert.equal(table.phases[0].quests[1].title, 'Footwork')
assert.equal(table.phases[1].quests[0].deadline, '2027-01-12')
assert.equal(table.title, 'Dance training')
console.log(
  'PDF fixtures passed for arts, fitness, history, unstructured notes, lists, skipped pages, links, deadlines, checklists and import limits',
)
// V5.8: preserve the wording and hierarchy, including a continuation across pages.
const syllabus=documentBytes([
  [
    ['Watercolor painting',25],
    ['Module 1 - Paper and brushes',17],
    ['1. Choose a brush',14],
    ['1.1 Round brushes',12,78],
    ['1.2 Flat brushes',12,78],
    ['Description: Compare the marks on wet paper.'],
    ['Notes: Keep a swatch for each brush.'],
    ['Resources: https://example.org/brushes https://example.org/paper'],
    ['- Wash the brush'],
    ['- Paint a line',12,78],
    ['Assignment: Make a swatch card',14],
    ['Deadline: 12 May 2027'],
    ['Page 1 of 2',10]
  ],
  [
    ['Module 2 - Color',17],
    ['- Mix blue and yellow'],
    ['- Wash the brush'],
    ['- Optional: Mix violet'],
    ['Project: Paint a landscape',15],
    ['Due date: 2027-06-01'],
    ['Page 2 of 2',10],
  ]
])
assert.deepEqual(new Uint8Array(await samplePdf().arrayBuffer()),syllabus)
const lesson=(await read(syllabus,'painting.pdf')).draft
assert.equal(lesson.phases.length,2)
const [paper,color]=lesson.phases
assert.equal(paper.quests.length,3)
assert.deepEqual(paper.quests[0].steps,['1.1 Round brushes','1.2 Flat brushes'])
assert.equal(paper.quests[0].prompt,'Description: Compare the marks on wet paper.\nResources: https://example.org/brushes https://example.org/paper')
assert.equal(paper.quests[0].notes,'Notes: Keep a swatch for each brush.')
assert.deepEqual(paper.quests[0].resources,['https://example.org/paper'])
assert.equal(paper.quests[1].title,color.quests[1].title)
assert.notEqual(paper.quests[1].id,color.quests[1].id)
assert.equal(paper.quests[2].deadline,'2027-05-12')
assert.equal(color.quests[3].deadline,'2027-06-01')
assert.equal(roadmap(lesson).nodes.filter(q=>q.challenge).length,2)
assert.equal(roadmap(lesson).nodes.find(n=>n.title==='1. Choose a brush').notes,paper.quests[0].notes)
const ambiguous=(await read(documentBytes([[['Week 1'],['- Study'],['Due: 04/05/27']]]),'due.pdf')).draft
assert.match(ambiguous.phases[0].review,/deadline/)
assert.equal(ambiguous.phases[0].quests[0].deadline,undefined)
assert.match(ambiguous.phases[0].quests[0].prompt,/04\/05/)
const web=(await read(documentBytes([[['Week 1'],['- Reference']]],'',
  '/Annots [<< /Subtype /Link /Rect [42 702 160 720] /A << /S /URI /URI (https://example.org/course) >> >>]'),'web.pdf')).draft
assert.equal(web.phases[0].quests[0].resource,'https://example.org/course')
const twoColumns=(await read(documentBytes([[
  ['Module 1',16,42,0],['Module 2',16,338,0],['- One',12,42,1],['- Three',12,338,1],
  ['- Two',12,42,2],['- Four',12,338,2],
]]),'columns.pdf')).draft
assert.deepEqual(twoColumns.phases.map(p=>p.quests.map(q=>q.title)),[['One','Two'],['Three','Four']])
const header=[['Module',12,42,0],['Assignment',12,156,0],['Checklist',12,310,0],['Due',12,471,0]]
const continuation=(await read(documentBytes(['One','Two'].map(name=>[
  ...header,['A',12,42,1],[name,12,156,1],['Part A; Part B',12,310,1],['2027-05-02',12,471,1]
])),'tasks.pdf')).draft
assert.equal(continuation.phases.length,1)
assert.equal(continuation.phases[0].quests[1].challenge,true)
assert.deepEqual(continuation.phases[0].quests[1].steps,['Part A','Part B'])
const arrow=(await read(documentBytes([[['Tree',24],['Root -> Left'],['Root -> Right'],['Leaf <- Right']]]),'tree.pdf')).draft
assert.deepEqual(arrow.links.map(([a,b])=>[a,b].map(id=>arrow.phases.find(p=>p.id===id).title)),[['Root','Left'],['Root','Right'],['Right','Leaf']])
// The fork is a single rendered path. Never add a synthetic Left -> Right edge.
for(const fill of ['1 1 0','0.72 0.85 1']){
  const image=fill+' rg 220 656 150 42 re f 50 496 150 42 re f 390 496 150 42 re f '+
    '0.1 0.5 0.95 RG 2 w 295 655 m 295 600 l 125 600 l 125 540 l S 295 600 m 465 600 l 465 540 l S 0 0 0 rg\n'
  const branches=(await read(documentBytes([[
    ['Root',12,264,2],['Left',12,99,7],['Right',12,428,7]
  ]],image),'branches.pdf')).draft
  assert.deepEqual(branches.phases.map(p=>p.title),['Root','Left','Right'])
  assert.deepEqual(branches.links.map(([a,b])=>[a,b].map(id=>branches.phases.findIndex(p=>p.id===id))),[[0,1],[0,2]])
  assert.ok(branches.phases.some(p=>p.review))
}
console.log('V5.8 PDF structure passed: descriptions, resources, links, named dates, repeated topics, projects, columns, tables and branching diagrams')

for (const filename of process.argv.slice(2)) {
  const { draft, pages } = await read(new Uint8Array(fs.readFileSync(filename)), basename(filename))
  const m = roadmap(draft)
  const ids = new Set(m.nodes.map((n) => n.id))
  assert.equal(ids.size, count(draft))
  assert(m.edges.every((e) => ids.has(e.source) && ids.has(e.target) && e.target !== e.source))
  assert.equal(new Set(m.edges.map((e) => e.source + '->' + e.target)).size, m.edges.length)
  for (const p of pages)
    for (const t of p.lines)
      assert(
        m.nodes.some((n) => n.source.page === p.page && n.source.text.includes(t.text)) ||
          draft.notes.some((n) => n.page === p.page && n.text.includes(t.text)) ||
          !p.diagram,
        'Unaccounted line: ' + t.text,
      )
  if (
    draft.title.startsWith('Backend Developer Roadmap') &&
    draft.phases.some((t) => t.title === 'NoSQL Databases')
  ) {
    const section = draft.phases.find((t) => t.title === 'NoSQL Databases')
    assert(section.quests.some((q) => q.title === 'MongoDB'))
    assert(
      draft.phases
        .find((t) => t.title === 'Containerization vs Virtualization')
        .quests.some((q) => q.title === 'Docker'),
    )
  }
  if (basename(filename) === 'cpp.pdf' && draft.title === 'C++ Developer Roadmap') {
    assert.equal(draft.phases[0].title, 'Introduction to Language')
    assert.deepEqual(
      draft.phases[0].quests.map((n) => n.title),
      ['What is C++?', 'Why use C++', 'C vs C++'],
    )
    assert.equal(draft.phases[0].quests[0].level, 'Beginner')
    assert(
      draft.phases
        .find((p) => p.title === 'Pointers and References')
        .quests.some((q) => q.title === 'Smart Pointers'),
    )
  }
  console.log(
    basename(filename),
    draft.phases.length,
    'phases,',
    m.nodes.length - draft.phases.length,
    'quests,',
    draft.phases.filter((p) => p.review).length,
    'flagged phases',
  )
}
