import { createId } from '../lib/id'
import type { Game } from '../types/game'

let database: Promise<IDBDatabase> | undefined
function openImages() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('questline.images', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('proofs')
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => { db.close(); database = undefined }
        resolve(db)
      }
      request.onerror = () => reject(request.error)
    })
    database.catch(() => { database = undefined })
  }
  return database
}

export async function readImage(source: string): Promise<string> {
  if (!source.startsWith('idb:')) return source
  const db = await openImages()
  return new Promise((resolve, reject) => {
    const request = db.transaction('proofs').objectStore('proofs').get(source)
    request.onsuccess = () => request.result ? resolve(request.result) : reject(Error('Missing proof image'))
    request.onerror = () => reject(request.error)
  })
}

async function writeImages(entries: Map<string, string>) {
  const db = await openImages()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('proofs', 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    const store = transaction.objectStore('proofs')
    for (const [image, ref] of entries) store.put(image, ref)
  })
}

function replaceImages(game: Game, refs: Map<string, string>): Game {
  if (!refs.size) return game
  function replace<T extends { image?: string }>(item: T): T {
    const image = item.image && refs.get(item.image)
    return image ? { ...item, image } : item
  }
  return {
    ...game,
    proofs: game.proofs.map(replace),
    social: game.social && { ...game.social, posts: game.social.posts.map(replace) },
  }
}

function images(game: Game) {
  const result = new Set<string>()
  for (const item of [...game.proofs, ...(game.social?.posts ?? [])]) {
    if (item.image) result.add(item.image)
  }
  return result
}

// Keep UI state untouched. Only publish a reference after the transaction commits.
// While a write is pending, an emergency flush can still save inline images.
export function imageCache(onCommit: () => void) {
  const saved = new Map<string, string>()
  const pending = new Set<string>()
  return (game: Game) => {
    const used = images(game)
    for (const key of saved.keys()) if (!used.has(key)) saved.delete(key)
    const batch = new Map<string, string>()
    for (const image of used) {
      if (image.startsWith('data:image/') && !saved.has(image) && !pending.has(image)) {
        batch.set(image, 'idb:' + createId())
        pending.add(image)
      }
    }
    if (batch.size) {
      void writeImages(batch).then(() => {
        for (const [image, ref] of batch) saved.set(image, ref)
        onCommit()
      }, () => {
        // Inline persistence remains available in browsers without IndexedDB.
      }).finally(() => {
        for (const image of batch.keys()) pending.delete(image)
      })
    }
    return replaceImages(game, saved)
  }
}

export async function portableSave(game: Game) {
  const refs = new Map<string, string>()
  for (const image of images(game)) {
    if (image.startsWith('idb:')) refs.set(image, await readImage(image))
  }
  return JSON.stringify(replaceImages(game, refs))
}

// Stage fresh image IDs before switching the JSON pointer. Never mutate the previous backup's blobs.
export async function stageImages(game:Game){
 const refs=new Map<string,string>()
 for(const image of images(game)){
  if(image.startsWith('idb:'))throw Error('This file only contains local image references. Export the full backup on the original device.')
  if(!/^data:image\/(png|webp|jpeg|jpg|gif);base64,[A-Za-z0-9+/]+=*$/i.test(image))throw Error('Unsupported proof image. Choose a full Questline backup.')
  refs.set(image,'idb:'+createId())
 }
 if(refs.size)await writeImages(refs)
 return replaceImages(game,refs)
}

// Only collect references owned by this save. Older versions and the other mode may share them.
export async function removeUnusedImages(game:Game,previous:string|null){
 try{
  const refs=new Set([...images(game)].filter(s=>s.startsWith('idb:')))
  for(const ref of previous?.match(/idb:[a-f0-9-]{36}/gi)??[])refs.add(ref)
  if(!refs.size)return
  const db=await openImages()
  for(let i=0;i<localStorage.length;i++){
   const k=localStorage.key(i)
   if(!k?.startsWith('questline.'))continue
   const raw=localStorage.getItem(k)||''
   for(const ref of raw.match(/idb:[a-f0-9-]{36}/gi)??[])refs.delete(ref)
  }
  const tx=db.transaction('proofs','readwrite')
  for(const ref of refs)tx.objectStore('proofs').delete(ref)
 }catch{/* If storage is unavailable leave the originals intact. */}
}
