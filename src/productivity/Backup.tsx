import { useState, useRef } from 'react'
import { Upload } from 'lucide-react'
import { migrate } from '../store/migration'
import { portableSave, stageImages, removeUnusedImages } from '../store/images'
import { useGame, restoreGame } from '../store/useGameStore'
import { download } from '../components/Recovery'
import type { Game } from '../types/game'

export function validateBackup(raw: string, demo: boolean) {
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    throw Error('This file is not readable JSON.')
  }
  if (
    !data?.profile ||
    data.welcome === true ||
    !Array.isArray(data.maps) ||
    !data.teams ||
    !data.social ||
    !data.version ||
    !Number.isFinite(Number(data.version))
  )
    throw Error('Use a full data backup. Import a roadmap blueprint from New Questline.')
  if (!!data.demo !== demo)
    throw Error('Switch to the ' + (demo ? 'personal' : 'demo') + ' profile to restore this backup.')
  const bad = () => {
    throw Error('The backup contains incomplete or invalid data. Your save is unchanged.')
  }
  if (
    !Array.isArray(data.proofs) ||
    !Array.isArray(data.social.posts) ||
    !Array.isArray(data.social.threads) ||
    !data.profile.outfit ||
    typeof data.profile.name !== 'string'
  )
    bad()
  if (
    ![data.daily, data.xp, data.lastDay, data.day, data.streak].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    data.daily > 500
  )
    bad()
  const safeId = (s: unknown) =>
    typeof s === 'string' && s.length > 0 && !['__proto__', 'prototype', 'constructor'].includes(s)
  const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
  const validImage = (s: unknown) =>
    !s ||
    (typeof s === 'string' && /^data:image\/(png|jpg|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/i.test(s))
  if (
    !isObject(data.profile.outfit) ||
    !isObject(data.teams) ||
    !isObject(data.social.interactions) ||
    !validImage(data.profile.photo) ||
    !validImage(data.profile.banner)
  )
    bad()
  for (const key of ['name', 'username', 'catName', 'id'])
    if (typeof data.profile[key] !== 'string') bad()
  for (const key of ['friends', 'requests', 'sent', 'blocked', 'applied', 'invites'])
    if (!Array.isArray(data[key]) || data[key].some((s: unknown) => typeof s !== 'string')) bad()
  if (
    data.activityDays &&
    (!isObject(data.activityDays) ||
      Object.values(data.activityDays).some(
        (d: any) => !Number.isFinite(d?.xp) || !Number.isFinite(d?.tasks),
      ))
  )
    bad()
  if (data.chatLog && !isObject(data.chatLog)) bad()
  for (const threads of [data.social.threads, ...Object.values(data.chatLog ?? {})]) {
    if (!Array.isArray(threads)) bad()
    for (const t of threads)
      if (
        !t ||
        typeof t.id !== 'string' ||
        typeof t.title !== 'string' ||
        !Array.isArray(t.items) ||
        t.items.some(
          (msg: any) => !msg || typeof msg.text !== 'string' || typeof msg.author !== 'string',
        )
      )
        bad()
  }
  for (const p of data.social.posts)
    if (!p || typeof p.text !== 'string' || typeof p.author !== 'string' || typeof p.id !== 'string')
      bad()
  for (const p of data.proofs)
    if (!p || typeof p.name !== 'string' || typeof p.title !== 'string' || typeof p.detail !== 'string')
      bad()
  const maps = new Set()
  for (const m of data.maps) {
    if (
      !m ||
      !safeId(m.id) ||
      maps.has(m.id) ||
      !Array.isArray(m.nodes) ||
      !Array.isArray(m.edges) ||
      typeof m.title !== 'string'
    )
      bad()
    maps.add(m.id)
    const ids = new Set()
    for (const n of m.nodes) {
      if (
        !n ||
        !safeId(n.id) ||
        typeof n.title !== 'string' ||
        typeof n.prompt !== 'string' ||
        !Array.isArray(n.checked) ||
        n.checked.some((c: unknown) => typeof c !== 'boolean') ||
        ids.has(n.id) ||
        !['Quest', 'Phase', 'Boss'].includes(n.kind) ||
        ![n.due, n.xp, n.position?.x, n.position?.y].every(Number.isFinite) ||
        !Array.isArray(n.steps) ||
        n.steps.some((x: unknown) => typeof x !== 'string')
      )
        bad()
      if (n.stepDue != null && (
        n.kind !== 'Phase' || !isObject(n.stepDue) ||
        Object.entries(n.stepDue).some(([key, value]) =>
          !/^\d+$/.test(key) || +key >= n.steps.length || !Number.isSafeInteger(value))
      )) bad()
      ids.add(n.id)
    }
    for (const e of m.edges) if (!ids.has(e?.source) || !ids.has(e?.target)) bad()
    if (m.current != null && typeof m.current !== 'string') bad()
  }
  for (const t of Object.values(data.teams) as Game['squad'][])
    if (!t || !Array.isArray(t.members) || t.members.some((m) => !m || typeof m.name !== 'string')) bad()
  if (
    data.focusLog != null &&
    (!Array.isArray(data.focusLog) ||
      data.focusLog.some(
        (v: any) =>
          !safeId(v?.id) ||
          (v.label != null && typeof v.label !== 'string') ||
          !Number.isFinite(v?.seconds) ||
          v.seconds < 0 ||
          !Number.isFinite(v.ended) ||
          !Number.isInteger(v.date),
      ))
  )
    bad()
  if (data.focus != null) {
    const f = data.focus
    if (
      !safeId(f.id) ||
      !Number.isInteger(f.total) ||
      f.total < 60000 ||
      f.total > 10800000 ||
      !Number.isFinite(f.remaining) ||
      f.remaining < 0 ||
      f.remaining > f.total ||
      (f.end != null && !Number.isFinite(f.end)) ||
      (f.label != null && typeof f.label !== 'string')
    )
      bad()
  }
  for (const p of [...data.proofs, ...data.social.posts])
    if (p?.image?.startsWith('idb:'))
      throw Error(
        'This file has device-only image links. Export the full backup on the original device.',
      )
  return migrate(data)
}
export function Restore({ close }: { close?: () => void }) {
  const [preview, P] = useState<Game>(),
    [error, E] = useState(''),
    [busy, B] = useState(false),
    [keepCopy, setKeepCopy] = useState(true)
  const file = useRef<HTMLInputElement>(null)
  const { game, setup } = useGame()
  async function read(f: File) {
    P(undefined)
    E('')
    B(true)
    try {
      if (f.size > 128 * 1024 * 1024) throw Error('Select a backup smaller than 128 MB.')
      P(validateBackup(await f.text(), !!game.demo))
    } catch (e) {
      E((e as Error).message)
    } finally {
      B(false)
    }
  }
  async function apply() {
    if (!preview) return
    B(true)
    let staged: Game | undefined
    try {
      if (!setup && keepCopy) {
        const current = await portableSave(game)
        download(current, 'Questline-before-restore-' + Date.now() + '.json')
      }
      staged = await stageImages(preview)
      restoreGame(staged, game)
      close?.()
    } catch (e) {
      if (staged) void removeUnusedImages(staged, null)
      E('Restore stopped. ' + (e as Error).message)
    } finally {
      B(false)
    }
  }
  return (
    <div className="ql-restore">
      <input
        ref={file}
        hidden
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void read(f)
        }}
      />
      {!preview && (
        <button className="outline-btn" disabled={busy} onClick={() => file.current?.click()}>
          <Upload size={16} />
          {busy ? 'Checking backup…' : 'Restore backup'}
        </button>
      )}
      {preview && (
        <div className="confirm-panel">
          <b>
            {preview.profile.name} · {preview.maps.filter((m) => !m.vacant).length} roadmaps ·{' '}
            {preview.xp} XP
          </b>
          <p>
            {setup
              ? 'Restore this profile on this device?'
              : 'Replace the current ' +
                (game.demo ? 'demo' : 'personal') +
                ' profile, including progress, chats and proofs?'}
          </p>
          {!setup && <label className="row">
            Download a copy of the current profile before restoring
            <input type="checkbox" checked={keepCopy} disabled={busy} onChange={(e) => setKeepCopy(e.target.checked)} />
          </label>}
          <div className="row">
            <button
              disabled={busy}
              onClick={() => {
                P(undefined)
                E('')
              }}
            >
              Cancel
            </button>
            <button className="black" disabled={busy} onClick={apply}>
              {busy ? 'Restoring…' : 'Confirm restore'}
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
