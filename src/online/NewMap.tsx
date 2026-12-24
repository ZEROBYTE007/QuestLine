import { useState } from 'react'
import { Plus } from 'lucide-react'

export function NewMap({ busy, create }: {
  busy: boolean
  create: (title: string, category: string, tasks: string[]) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [title, name] = useState('')
  const [category, choose] = useState('Tech')
  const [list, edit] = useState('')
  const tasks = list.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const valid = title.trim() && tasks.length && tasks.length <= 300 && tasks.every(t => t.length <= 150)
  if (!open) return <button disabled={busy} className="primary" onClick={() => setOpen(true)}><Plus/>New online roadmap</button>
  return <form className="new-map" onSubmit={async e => {
    e.preventDefault()
    if (!valid || busy) return
    if (await create(title.trim(), category, tasks)) {
      setOpen(false)
      name('')
      edit('')
    }
  }}>
    <label>Roadmap name<input maxLength={100} required value={title} onChange={e => name(e.target.value)}/></label>
    <label>Category<select value={category} onChange={e => choose(e.target.value)}>
      {['Tech','Creative','Academics','Fitness'].map(c => <option key={c}>{c}</option>)}
    </select></label>
    <label>Quests · one per line<textarea rows={4} required value={list} onChange={e => edit(e.target.value)}/></label>
    <small>Private to your online profile. Up to 300 quests, 150 characters each. Each is worth 40 base XP.</small>
    <div className="tools"><button type="submit" className="primary" disabled={busy || !valid}>Create roadmap</button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button></div>
  </form>
}
