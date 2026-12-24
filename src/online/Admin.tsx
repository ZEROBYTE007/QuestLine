import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, LockKeyhole, RefreshCw, Search, ShieldCheck, Users, X } from 'lucide-react'
import type { CloudAdapter, Dashboard, Member } from '../backend/cloud'
import './admin.css'

type Action = 'approve' | 'reject' | 'suspend' | 'revoke' | 'open' | 'close'
const labels = {approve:'Approve', reject:'Reject', suspend:'Suspend', revoke:'Revoke access', open:'Open registration', close:'Return to private beta'}
const explanations = {
  approve: 'This player can open their online profile and roadmaps.',
  reject: 'The player will stay blocked even if registration opens. You can approve them later.',
  suspend: 'Online access will pause until an administrator restores it. Progress is kept.',
  revoke: 'This player will lose online access until approved again. Existing progress is kept.',
  open: 'Anyone with a verified email can join on their next visit, including pending players. Rejected, suspended and revoked players stay blocked. More users may use up the free allowance faster.',
  close: 'New players will need approval. Everyone already approved keeps access.',
}
const date = (value: string) => new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})
const label = (action:Action, member?:Member) => action==='approve' && member?.state==='suspended' ? 'Restore' : labels[action]

export function Admin({api}: {api: Pick<CloudAdapter,'dashboard'|'decide'>}) {
  const [data, setData] = useState<Dashboard>()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, report] = useState('')
  const [failure, fail] = useState('')
  const [intent, ask] = useState<{action: Action; member?: Member}>()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (intent) dialog.current?.showModal()
    else dialog.current?.close()
  }, [intent])
  useEffect(() => {
    let valid=true
    setLoading(true)
    fail('')
    const timer = window.setTimeout(() => {
      api.dashboard(search,filter,page).then(next => {
        if (!valid) return
        if (!next.users.length && page>0) setPage(0)
        else setData(next)
      }).catch(() => {
        if (valid) {
          setData(undefined)
          fail('Could not load the dashboard. Check your connection and admin access, then refresh.')
        }
      }).finally(() => { if (valid) setLoading(false) })
    }, search ? 250 : 0)
    return () => { valid=false; window.clearTimeout(timer) }
  }, [api,search,filter,page,revision])
  function choose(state:string) {
    setFilter(state)
    setPage(0)
    report('')
  }
  async function apply(action:Action, member?:Member) {
    if (!data || busy || loading) return
    setBusy(true)
    report('')
    try {
      await api.decide(action,member?.id ?? '',member?.version ?? String(data.open))
      report(member ? 'Access updated for ' + member.email + '.' : 'Registration updated.')
    } catch (error) {
      report(error instanceof Error && error.message==='STALE_VERSION'
        ? 'Another admin updated this entry. Review the refreshed list.'
        : 'Could not confirm this change. Check the refreshed status before retrying.')
    } finally {
      ask(undefined)
      setBusy(false)
      refresh(n=>n+1)
    }
  }
  const blocked = busy || loading
  const actionButton = (action:Action, member:Member) =>
    <button disabled={blocked} className={action==='approve' ? 'primary' : ''} onClick={() =>
      action==='approve' && member.state==='pending' ? void apply(action,member) : ask({action,member})}>
      {action==='approve' && <Check/>}{label(action,member)}
    </button>
  return <div className="admin">
    <div className="ad-line">
      <div><span className="eyebrow"><ShieldCheck/>Administration</span><h1>Player access</h1></div>
      <button disabled={blocked} aria-label="Refresh dashboard" onClick={()=>refresh(n=>n+1)}><RefreshCw/></button>
    </div>
    {failure && <p className="problem" role="alert">{failure}</p>}
    {!data && loading && <p role="status">Loading players…</p>}
    {data && <>
      <div className="ad-metrics">
        <div><span>Total players</span><strong>{data.total}</strong><small>Verified emails</small></div>
        <div><span>Active players</span><strong>{data.active}</strong><small>Last 7 days</small></div>
        <div><span>Registrations</span><strong>{data.newUsers}</strong><small>Last 7 days</small></div>
        <div><span>Pending</span><strong>{data.pending}</strong><small>Awaiting review</small></div>
      </div>
      <section className="ad-line ad-access">
        <div><h2>{data.open?<Users/>:<LockKeyhole/>}{data.open?'Open registration':'Private beta'}</h2>
          <p>{data.open?'Verified players join automatically.':'New players need approval to join.'}</p></div>
        <button disabled={blocked} onClick={()=>ask({action:data.open?'close':'open'})}>{data.open?'Make private':'Open registration'}</button>
      </section>
      <section className="ad-directory">
        <div className="ad-filters">
          <label><Search/><input type="search" aria-label="Search players" placeholder="Search name, email or handle" maxLength={200}
            value={search} onChange={e=>{setSearch(e.target.value);setPage(0);report('')}}/></label>
          <select aria-label="Filter players" value={filter} onChange={e=>choose(e.target.value)}>
            <option value="all">All players</option><option value="pending">Pending ({data.pending})</option>
            <option value="approved">Approved</option><option value="suspended">Suspended</option>
            <option value="rejected">Rejected</option><option value="revoked">Revoked</option>
          </select>
        </div>
        {message && <p role="status" className="ad-message">{message}</p>}
        <ul aria-busy={blocked} aria-label="Players">
          {data.users.map(user=><li key={user.id} className="ad-line">
            <div className="ad-person">
              <div><b>{user.name && user.name!=='Player' ? user.name : user.email}</b>
                <span className="ad-state" data-status={user.state}>{user.admin?'Admin':user.state}</span></div>
              {user.name && user.name!=='Player' && <p>{user.email}</p>}
              <small>{user.handle && '@'+user.handle+' · '}Joined {date(user.joined)}{user.seen && ' · Last active '+date(user.seen)}</small>
            </div>
            {!user.admin && <div className="ad-actions">
              {user.state==='pending' && actionButton('reject',user)}
              {user.state==='approved' && actionButton('suspend',user)}
              {(user.state==='approved'||user.state==='suspended') && actionButton('revoke',user)}
              {user.state!=='approved' && actionButton('approve',user)}
            </div>}
          </li>)}
        </ul>
        {!data.users.length && <p className="ad-empty">{loading?'Loading…':filter==='pending' && !search?'No pending requests.':'No players match this search.'}</p>}
        {data.matches>20 && <div className="ad-line ad-pages">
          <button disabled={!page || blocked} onClick={()=>setPage(page-1)}><ArrowLeft/>Previous</button>
          <small>{page+1} of {Math.ceil(data.matches/20)}</small>
          <button disabled={(page+1)*20>=data.matches || blocked} onClick={()=>setPage(page+1)}>Next<ArrowRight/></button>
        </div>}
      </section>
      <p className="ad-note">Active players opened their online profile in the last seven days and still have access. Times before tracking began aren’t included.</p>
    </>}
    <dialog ref={dialog} aria-labelledby="decision-title" onCancel={e=>{e.preventDefault();if(!busy)ask(undefined)}}>
      {intent && <>
        <h2 id="decision-title">{label(intent.action,intent.member)}{intent.member?' · '+intent.member.email:''}?</h2>
        <p>{explanations[intent.action]}</p>
        <div className="ad-actions"><button disabled={busy} onClick={()=>ask(undefined)}><X/>Cancel</button>
          <button disabled={blocked} className="primary" onClick={()=>void apply(intent.action,intent.member)}>{label(intent.action,intent.member)}</button>
        </div>
      </>}
    </dialog>
  </div>
}
