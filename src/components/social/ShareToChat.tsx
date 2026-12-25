import {useLive} from './live'
import { ProofImage } from '../ProofImage'
import { useEffect, useRef, useState } from 'react'
import { Check, Search, Send, X } from 'lucide-react'
import type { Post } from '../../data/social'
import { matchesPlayer } from '../../store/profile'
import { useGame } from '../../store/useGameStore'
import { Avatar } from './FriendsActivityPanel'
import { sharePost, shareRecipients } from './useSocial'

export function ShareToChat({ post, close }: { post: Post; close: () => void }) {
  const { game, notify } = useGame()
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, search] = useState('')
  const [selected, select] = useState<string[]>([])
  const [error, setError] = useState('')
  const live=useLive()
  const [busy,wait]=useState(false)
  const recipients = live?new Map(live.threads.map(t=>[t.id,t])):shareRecipients(game)
  const matches = [...recipients.values()].filter(recipient =>
    live||recipient.group
      ? recipient.title.toLowerCase().includes(query.trim().toLowerCase())
      : matchesPlayer(recipient.id, query))

  useEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    return () => sheet.close()
  }, [])

  function toggle(id: string) {
    setError('')
    select(ids => ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id])
  }

  async function submit() {
    if(busy)return
    wait(true)
    const ok=live?await live.write('share',{post:post.id,rooms:selected.map(room=>({room,id:crypto.randomUUID()}))}):sharePost(post, selected)
    wait(false)
    if (!ok) {
      setError('A recipient is unavailable. Check your selection and try again.')
      return
    }
    const destination = selected.length === 1 ? recipients.get(selected[0])!.title : selected.length + ' chats'
    close()
    notify('Sent to ' + destination)
  }

  return (
    <dialog ref={dialog} className="share-sheet" aria-labelledby="share-title" onCancel={close}
      onClick={event => { if (event.target === dialog.current) close() }}>
      <div className="share-content">
        <div className="row">
          <h1 id="share-title">Share to Chat</h1>
          <button aria-label="Close share picker" onClick={close}><X /></button>
        </div>
        <div className="share-preview">
          {post.image ? <ProofImage src={post.image} alt="" /> : <Avatar name={post.author} size={40} />}
          <div>
            <b>{post.author === 'You' ? game.profile.name : post.author} · {post.kind}</b>
            <p>{post.title || post.text || post.road}</p>
          </div>
        </div>
        <label className="share-search">
          <Search aria-hidden="true" />
          <input type="search" aria-label="Search people and groups" placeholder="Search people and groups"
            value={query} onChange={e => search(e.target.value)} />
        </label>
        {selected.length > 0 && <div className="share-selected" aria-label="Selected recipients">
          {selected.map(id => {
            const title = recipients.get(id)?.title ?? 'Unavailable'
            return <button key={id} aria-label={'Remove ' + title} onClick={() => toggle(id)}>{title}<X /></button>
          })}
        </div>}
        <div className="share-people" role="group" aria-label="Recipients">
          {matches.map(({ id, title, group }) => {
            const picked = selected.includes(id)
            return <button key={id} aria-pressed={picked} aria-label={group ? title + ' group' : title}
              title={title} onClick={() => toggle(id)}>
              <span className="share-portrait">
                <Avatar name={live?title:id} group={group} size={62} />
                {picked && <span className="share-check"><Check /></span>}
              </span>
              <span className="share-name">{title}</span>
            </button>
          })}
          {!matches.length && <p>{recipients.size ? 'No matching people or groups.' : 'Add a friend or join a group to share posts.'}</p>}
        </div>
        {selected.length>12&&<p>Choose up to 12 chats at once.</p>}
        {live&&<small>Only friends of the original author can see this post.</small>}
        {error && <p role="alert">{error}</p>}
        <button className="black share-send" onClick={submit} disabled={busy||!selected.length||selected.length>12}>
          <Send /> {selected.length ? 'Send to ' + selected.length + (selected.length === 1 ? ' chat' : ' chats') : 'Send'}
        </button>
      </div>
    </dialog>
  )
}
