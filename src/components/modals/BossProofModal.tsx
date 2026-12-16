import { useState, useEffect } from 'react'
import { taskById } from '../map/tasks'
import { active, useGame } from '../../store/useGameStore'
export function BossProofModal() {
  const { game, selected, finish, pendingTask, set } = useGame(),
    m = pendingTask ? game.maps.find((v) => v.id === pendingTask.mapId) : active(game),
    n = m && taskById(m, pendingTask?.id ?? selected)
  const [url, U] = useState(''),
    [text, T] = useState(''),
    [preview, P] = useState(''),
    [image, I] = useState('')
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  if (!m || !n || n.done || m.archivedAt)
    return (
      <>
        <h1>Quest unavailable</h1>
        <p>This quest was completed or removed while you were working.</p>
        <button
          className="black"
          onClick={() => set({ dialog: '', pendingTask: undefined, selected: '' })}
        >
          Close
        </button>
      </>
    )
  const type=n.proofType??'any'
  const show=(kind:string)=>type==='any'||type===kind
  const valid=(show('link')&&/^https?:\/\/\S+$/i.test(url)) ||
    (show('text')&&text.split('\n').filter(l=>l.trim()).length>=2) || (show('image')&&!!image)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valid)
          finish(
            n.id,
            { name: 'You', title: n.title, detail: url || text || 'Image proof', image, respect: 0 },
            undefined,
            m.id,
          )
      }}
    >
      <h1>Upload Boss Proof</h1>
      <b>{n.title}</b>
      <p>{n.prompt}</p>
      {show("image")&&<label>
        Image
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0]
            P(f ? URL.createObjectURL(f) : '')
            I('')
          }}
        />
      </label>}
      {preview && (
        <img
          key={preview}
          src={preview}
          alt="Proof preview"
          className="max-h-40 object-contain"
          onLoad={(e) => {
            const img = e.currentTarget,
              c = document.createElement('canvas')
            c.width = Math.max(1, Math.min(img.naturalWidth, 480))
            c.height = Math.max(1, Math.min(640, (c.width * img.naturalHeight) / img.naturalWidth))
            c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
            I(c.toDataURL('image/jpeg', 0.75))
          }}
        />
      )}
      {show("link")&&<label>
        Project link
        <input
          type="url"
          placeholder="https://"
          pattern="https?://.+"
          value={url}
          onChange={(e) => U(e.target.value)}
        />
      </label>}
      {show("text")&&<label>
        Two lines of takeaways
        <textarea value={text} onChange={(e) => T(e.target.value)} />
      </label>}
      <p role="status">
        {valid ? 'Proof ready' : type!=='any'?'Provide the required proof above.':'Add a link, an image, or at least two lines of takeaways.'}
      </p>
      <button className="black" disabled={!valid}>
        Post proof & claim XP
      </button>
    </form>
  )
}
