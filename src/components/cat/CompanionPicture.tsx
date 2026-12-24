import { useEffect, useState } from 'react'
import type { Outfit } from '../../store/profile'
import type { Companion } from '../../data/companions'
import type { CatPose } from './poses'
import { companionAsset } from './companionAssets'

const drawings = new Map<string, Promise<string>>()
function loadDrawing(src: string) {
  const cached = drawings.get(src)
  if (cached) return cached
  // The single-file edition can read its UTF-8 artwork directly, even offline.
  const pending = src.startsWith('data:')
    ? Promise.resolve(new TextDecoder().decode(Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), c => c.charCodeAt(0))))
    : fetch(src).then(r => {
        if (!r.ok) throw Error('Missing companion drawing')
        return r.text()
      })
  drawings.set(src, pending)
  pending.catch(() => drawings.delete(src))
  return pending
}

// Only fixed, local shapes enter the SVG. Never insert save data as markup.
function wardrobeShapes(collar?: string, accessory?: string) {
  const ink = collar === 'Rose' ? '#f989a5' : collar === 'Sage' ? '#7cc6aa' : collar === 'Sunbell' ? '#ee9237' : ''
  let svg = ink ? '<path d="M188 308Q256 338 324 308" stroke="#523641" stroke-width="18" fill="none"/>' +
    '<path d="M188 308Q256 338 324 308" stroke="' + ink + '" stroke-width="12" fill="none"/>' : ''
  if (collar === 'Sunbell') svg += '<circle cx="256" cy="337" r="14" fill="#ffcf53" stroke="#875029" stroke-width="4"/>'
  if (accessory === 'Glasses') svg += '<g fill="none" stroke="#945428" stroke-width="7"><circle cx="192" cy="194" r="49"/><circle cx="320" cy="194" r="49"/><path d="M241 193Q256 183 271 193"/></g>'
  if (accessory === 'Headphones') svg += '<path d="M96 194C94 15 418 15 416 194" fill="none" stroke="#695891" stroke-width="16"/><g fill="#ad99e3" stroke="#483c67" stroke-width="5"><rect x="75" y="151" width="42" height="93" rx="20"/><rect x="395" y="151" width="42" height="93" rx="20"/></g>'
  if (accessory === 'Crown') svg += '<path d="M222 91L213 45L236 61L256 33L276 61L299 45L290 91Z" fill="#ffcb54" stroke="#944d23" stroke-width="5"/><circle cx="256" cy="72" r="8" fill="#d45c67"/>'
  return svg
}

export function dressDrawing(source: string, moving: boolean, collar?: string, accessory?: string) {
  // For reduced motion and thumbnails retain each transform's first sample.
  const svg = moving ? source : source.replace(
    /<g>\s*<animateTransform [^>]*?type="(translate|rotate|scale)"[^>]*?values="([^;"]+)[^>]*\/>/g,
    '<g transform="$1($2)">',
  )
  return svg.replace('<!--gear-->', wardrobeShapes(collar, accessory))
}

export function CompanionPicture({ name, pose, moving, outfit, poster }: {
  name: Companion
  pose: CatPose
  moving: boolean
  outfit?: Outfit
  poster: boolean
}) {
  const vector = companionAsset(name, pose, 'svg')
  const photo = companionAsset(name, pose, 'webp')
  const { collar, accessory } = outfit ?? {}
  const [image, setImage] = useState('')
  useEffect(() => {
    if (poster) return
    let active = true
    loadDrawing(vector).then(source => {
      if (!active) return
      const svg = dressDrawing(source, moving, collar, accessory)
      setImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
    }).catch(() => { if (active) setImage(photo) })
    return () => { active = false }
  }, [vector, photo, poster, moving, collar, accessory])
  return <img alt="" draggable={false} className="companion-picture" src={poster ? photo : image || photo} />
}
