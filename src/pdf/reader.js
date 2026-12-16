import { extractPage } from './extract.js'
export async function readWithEngine(file, signal, status, getEngine, openWorker, createCanvas) {
  if (file.size > 25 * 1024 * 1024) throw Error('Please select a PDF under 25 MB.')
  signal.throwIfAborted()
  const data = new Uint8Array(await file.arrayBuffer())
  if (!new TextDecoder().decode(data.slice(0, 1024)).includes('%PDF-'))
    throw Error('This file does not have a PDF header. Choose a PDF document.')
  const pdf = await getEngine()
  signal.throwIfAborted()
  let job, handle, port
  const pages = []
  const release = () => pages.forEach((page) => URL.revokeObjectURL(page.url))
  let fail
  const failure = new Promise((_, reject) => {
    fail = reject
  })
  const wait = (p) => Promise.race([p, failure])
  const stop = () => fail(signal.reason || new DOMException('Cancelled', 'AbortError'))
  signal.addEventListener('abort', stop, { once: true })
  try {
    handle = openWorker()
    handle.worker.addEventListener(
      'error',
      () => fail(Error('The PDF reader stopped. Try reopening the file in a current browser.')),
      { once: true },
    )
    port = new pdf.PDFWorker({ port: handle.worker })
    job = pdf.getDocument({
      data,
      worker: port,
      isEvalSupported: false,
      enableXfa: false,
      maxImageSize: 16000000,
      useSystemFonts: true,
    })
    const doc = await wait(job.promise)
    if (doc.numPages > 60)
      throw Error('This document has over 60 pages. Save the section you need as a shorter PDF first.')
    const metadata = await wait(doc.getMetadata().catch(() => null))
    const canvas = createCanvas()
    let total = 0,
      bytes = 0
    for (let i = 1; i <= doc.numPages; i++) {
      signal.throwIfAborted()
      status('Reading page ' + i + ' of ' + doc.numPages)
      const page = await wait(doc.getPage(i))
      const record = await wait(extractPage(pdf, page, canvas, i))
      total += record.lines.length+(record.unlinked?.length??0)
      if (total > 5500)
        throw Error('Too many lines for one import. Save a smaller range of pages as a PDF.')
      const blob = await wait(new Promise((resolve) => canvas.toBlob(resolve, 'image/png')))
      signal.throwIfAborted()
      if (!blob) throw Error('Could not render page ' + i + '.')
      bytes += blob.size
      if (bytes > 96 * 1024 * 1024)
        throw Error('Page images are too large. Save a shorter selection of pages.')
      pages.push({ ...record, url: URL.createObjectURL(blob) })
      page.cleanup()
      canvas.width = canvas.height = 1
    }
    if (!total)
      throw Error('No selectable text found. Use a searchable PDF or run OCR on a scanned copy first.')
    return { pages, meta: metadata?.info?.Title || '', filename: file.name, release }
  } catch (e) {
    release()
    if (e.name === 'PasswordException') throw Error('This PDF is locked. Select an unlocked copy.')
    if (e.name === 'InvalidPDFException')
      throw Error('Could not read this PDF. Check the file or export a fresh copy.')
    throw e
  } finally {
    signal.removeEventListener('abort', stop)
    if (job) await wait(job.destroy()).catch(() => {})
    port?.destroy()
    handle?.close()
  }
}
