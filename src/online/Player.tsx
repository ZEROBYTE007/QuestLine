import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Circle, Map as MapIcon, Pencil } from 'lucide-react'
import { useUsername } from './Username'
import type { CloudAdapter, CloudCommand, CloudSession } from '../backend/cloud'
import type { MapSnapshot } from '../backend/contracts'

export function Account({
  usernameApi,
  saveError,
  account,
  busy,
  onSave,
}: {
  usernameApi?:CloudAdapter|null
  saveError?:string
  account: CloudSession
  busy: boolean
  onSave: (name: string, handle: string) => void
}) {
  const { profile, preferences, player } = account
  const [editing, edit] = useState(false)
  const [handle,change]=useState(profile.handle)
  const claim=useUsername({value:handle,change,api:editing?usernameApi:null,current:profile.handle,disabled:busy,saveError})
  useEffect(() => {edit(false);change(profile.handle)}, [profile])
  return (
    <section className="account">
      <div className="identity">
        <div>
          <span className="eyebrow">Profile</span>
          <h1>{profile.display_name}</h1>
          <p>
            @{profile.handle} · {preferences.visibility}
          </p>
        </div>
        {player && !editing && (
          <button onClick={() => {change(profile.handle);edit(true)}} disabled={busy}>
            <Pencil /> Edit profile
          </button>
        )}
      </div>
      {editing && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const values = new FormData(event.currentTarget)
            if(!claim.blocked)onSave(String(values.get('name')),claim.username)
          }}
        >
          <label>
            Display name
            <input name="name" required maxLength={32} defaultValue={profile.display_name} />
          </label>
          {claim.field}
          <button className="primary" disabled={claim.blocked||busy}>
            Save profile
          </button>
          <button type="button" onClick={() => edit(false)}>
            Cancel
          </button>
        </form>
      )}
      {player ? (
        <>
          <dl>
            <div>
              <dt>Level {player.level}</dt>
              <dd>{player.lifetimeXp} XP</dd>
            </div>
            <div>
              <dt>Daily goal</dt>
              <dd>
                {player.daily} / {preferences.goal} XP
              </dd>
            </div>
            <div>
              <dt>Streak</dt>
              <dd>
                {player.streak} {player.streak === 1 ? 'day' : 'days'}
              </dd>
            </div>
            <div>
              <dt>Gold</dt>
              <dd>{player.coins}</dd>
            </div>
          </dl>
          <small>
            Season {player.seasonNumber} · Day {player.day} of 90 · {player.rank} · {player.xp} XP ·{' '}
            {preferences.timezone}
          </small>
        </>
      ) : (
        <p>
          Daily goal · {preferences.goal} XP. Profile viewing is available. Apply the remaining database
          migrations through B05 to enable edits and maps.
        </p>
      )}
    </section>
  )
}

type Update = (command: CloudCommand, done: boolean) => void
type Row = {
  id: string
  title: string
  group: string
  done: boolean
  version?: number
  proof?: 'image' | 'link' | 'text' | 'any'
}

// Stable step IDs identify playable phase children. Quest checklist items never earn XP.
function tasks({ graph, progress }: MapSnapshot) {
  const states = new Map(progress.nodes.map((node) => [node.id, node]))
  return graph.nodes.flatMap<Row>((node) => {
    const state = states.get(node.id)
    if (!state) return []
    if (node.kind !== 'Phase')
      return [
        {
          id: node.id,
          title: node.title,
          group: node.kind,
          done: state.done,
          version: state.version,
          proof: node.kind === 'Boss' || node.challenge ? (node.proofType ?? 'any') : undefined,
        },
      ]
    const steps = new Map(state.steps.map((step) => [step.id, step]))
    return node.steps.map((step) => ({
      id: step.id,
      title: step.title,
      group: node.title,
      done: !!steps.get(step.id)?.checked,
      version: steps.get(step.id)?.version,
      proof: undefined,
    }))
  })
}

function Task({ task, map, busy, change }: { task: Row; map: MapSnapshot; busy: boolean; change: Update }) {
  const [adding, add] = useState(false)
  const proof = !task.done && task.proof
  const image = proof === 'image'
  function submit(value = '') {
    if (task.version === undefined) return
    const link = proof === 'link' || (proof === 'any' && /^https?:\/\//i.test(value))
    change(
      {
        mapId: map.graph.id,
        revision: map.graph.revision,
        taskId: task.id,
        expectedVersion: task.version,
        requestId: crypto.randomUUID(),
        ...(link
          ? { proofLink: value }
          : value
            ? {
                proof: {
                  title: task.title,
                  detail: value,
                  respect: 0,
                  name: '',
                },
              }
            : {}),
      },
      !task.done,
    )
  }
  return (
    <li>
      <div className="task">
        {task.done ? <Check /> : <Circle />}
        <div>
          <small>{task.group}</small>
          <h3>{task.title}</h3>
        </div>
        <button
          disabled={busy || task.version === undefined || image}
          onClick={() => (proof ? add(!adding) : submit())}
        >
          {task.done
            ? 'Reopen'
            : image
              ? 'Image required'
              : proof
                ? adding
                  ? 'Cancel'
                  : 'Add proof'
                : 'Complete'}
        </button>
      </div>
      {image && <small>Private image uploads are coming in B06.</small>}
      {adding && proof && !image && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit(String(new FormData(event.currentTarget).get('proof')).trim())
          }}
        >
          <label>
            {proof === 'link' ? 'Evidence URL' : proof === 'text' ? 'Describe your work' : 'Evidence or URL'}
            <input name="proof" required type={proof === 'link' ? 'url' : 'text'} maxLength={4000} />
          </label>
          <button disabled={busy} className="primary">
            Submit and complete
          </button>
        </form>
      )}
    </li>
  )
}

export function Roadmap({
  view,
  busy,
  open,
  change,
}: {
  view: { account: CloudSession; map?: MapSnapshot }
  busy: boolean
  open: (id?: string) => void
  change: Update
}) {
  const { account, map } = view
  if (!account.player) return null
  if (!map)
    return (
      <section className="maps">
        <h2>
          <MapIcon /> Online roadmaps
        </h2>
        {!account.maps.length && (
          <p>
            No online roadmaps yet. Your local maps stay on this
            device.
          </p>
        )}
        {account.maps.map((item) => (
          <button className="map-link" key={item.id} disabled={busy} onClick={() => open(item.id)}>
            <span>
              <small>
                {item.category} · {item.role}
              </small>
              {item.title}
            </span>
            <ArrowRight />
          </button>
        ))}
      </section>
    )
  const items = tasks(map)
  const locked = !!(map.progress.state.paused || map.progress.state.archivedAt)
  return (
    <section className="maps">
      <button disabled={busy} onClick={() => open()}>
        <ArrowLeft /> All roadmaps
      </button>
      <h2>{map.graph.title}</h2>
      <p>
        {items.filter((t) => t.done).length} of {items.length} complete · Your progress
        {locked && ' · Paused or archived'}
      </p>
      <ul>
        {items.map((task) => (
          <Task
            key={task.id + ':' + task.version}
            map={map}
            task={task}
            busy={busy || locked}
            change={change}
          />
        ))}
      </ul>
    </section>
  )
}
