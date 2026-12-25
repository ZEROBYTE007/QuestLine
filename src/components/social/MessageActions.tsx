import { useLive } from './live'
import { useEffect, useRef, useState } from 'react'
import { Copy, Pencil, Pin, Reply, Trash2, X } from 'lucide-react'
import type { MessageData } from '../../data/social'
import { useGame } from '../../store/useGameStore'
import { deleteMessage, updateThread } from './useSocial'

export const reactions = ['❤️','😂','🔥','👍','😭','🎉']
export function reactionsFor(m: MessageData): Record<string,string> {
  return m.reactions ?? (m.reaction ? { You: m.reaction } : {})
}

type Props = {
  message: MessageData
  threadId: string
  close: () => void
  reply: () => void
}

export function MessageActions({message:m, threadId, close, reply}: Props) {
  const live=useLive()
  const [busy,wait]=useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  const [action, choose] = useState('')
  const [text, write] = useState(m.text)
  const mine = m.author === 'You'
  const votes = reactionsFor(m)
  useEffect(() => { ref.current?.showModal() }, [])

  async function apply(result: Promise<boolean>){
    wait(true)
    const ok=await result
    wait(false)
    if(ok)close()
  }
  function change(patch: Partial<MessageData>) {
    if(live)return apply(patch.edited?live.write('edit',{id:m.id,text:patch.text}):live.mark(m.id,'pin',!!patch.pinned))
    const thread = useGame.getState().game.social!.threads.find(t => t.id === threadId)
    if (!thread) return
    const items = thread.items.map(i => i.id === m.id ? { ...i, ...patch } : i)
    updateThread(threadId, { items })
    close()
  }

  function remove(everyone=false) {
    if(live)return apply(everyone?live.write('delete',{kind:'message',id:m.id}):live.mark(m.id,'hide',true))
    deleteMessage(threadId, m.id)
    close()
  }

  function react(emoji:string) {
    if(live)return apply(live.mark(m.id,'emoji',votes.You!==emoji,emoji))
    const next = { ...votes }
    if (next.You === emoji) delete next.You
    else next.You = emoji
    change({ reactions: next, reaction: undefined })
  }

  return <dialog className="message-options" ref={ref} aria-label="Message actions" onCancel={e => { e.stopPropagation(); close() }}
    onClick={e => { if (e.target === ref.current) close() }}>
    <article inert={busy}>
      <div className="row"><b>{m.author}</b><button aria-label="Close actions" onClick={close}><X /></button></div>
      {live?.failure&&<p role="alert">{live.failure}</p>}
      {action === 'edit' ? <>
        <textarea aria-label="Edit message" maxLength={2000} autoFocus value={text} onChange={e => write(e.target.value)} />
        <button className="black" disabled={!text.trim()} onClick={() => change({text:text.trim(), edited:true})}>Save changes</button>
      </> : action === 'delete' ? <>
        <p>{threadId === 'Notes' ? 'Delete this note?' : 'Delete this message?'}</p>
        {threadId === 'Notes' ? <button className="black" onClick={()=>remove()}>Delete note</button> : <>
          <button className="outline-btn" onClick={()=>remove()}>Delete for me</button>
          {mine && <button className="black" onClick={()=>remove(true)}>Delete for everyone</button>}
        </>}
        <button onClick={close}>Cancel</button>
      </> : <>
        <p>{m.text || m.card?.title}</p>
        {!m.deleted && <>
          <div className="emoji-row">{reactions.map(r => <button key={r} aria-pressed={votes.You===r} onClick={() => react(r)}>{r}</button>)}</div>
          {Object.keys(votes).length > 0 && <small>{Object.entries(votes).map(([who,r]) => who+' '+r).join(' · ')}</small>}
          <button onClick={reply}><Reply /> Reply</button>
          <button onClick={async () => {
            try { await navigator.clipboard.writeText(m.text || m.card?.title || ''); close() }
            catch { window.prompt('Copy message',m.text || m.card?.title) }
          }}><Copy /> Copy</button>
          <button onClick={() => change({pinned:!m.pinned})}><Pin /> {m.pinned ? 'Unpin' : 'Pin'}</button>
          {mine && !m.card && <button onClick={() => choose('edit')}><Pencil /> Edit</button>}
        </>}
        <button onClick={() => choose('delete')}><Trash2 /> Delete</button>
      </>}
    </article>
  </dialog>
}
