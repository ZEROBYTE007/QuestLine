import { Component, useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { useGame, flushSave } from '../store/useGameStore'
import { blockedMessage, conflictMessage } from '../store/persistence'
import { portableSave } from '../store/images'

export function download(contents: string, filename: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export function ExportSave({ label = 'Export save' }: { label?: string }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function backup() {
    setBusy(true)
    try {
      const json = await portableSave(useGame.getState().game)
      download(json, 'Questline-backup.json')
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return <>
    <button className="outline-btn" disabled={busy} onClick={backup}>{busy ? 'Preparing backup…' : label}</button>
    {failed && <p role="alert">Some images couldn’t be read. <button className="outline-btn"
      onClick={() => download(JSON.stringify(useGame.getState().game), 'Questline-local-references.json')}>
      Export with local image references</button></p>}
  </>
}

export function SaveNotice() {
  const warning = useGame(s => s.storageWarning)
  const recovery = useGame(s => s.recovery)
  const [dismissed, dismiss] = useState('')
  useEffect(() => { if (!warning) dismiss('') }, [warning])
  if (!warning && recovery === undefined) return null
  const message = warning || 'A save couldn’t be loaded. Its original data was kept. Check your progress before continuing.'
  if (dismissed === message && recovery === undefined) return null
  return <section role="alert" className="save-notice">
    <AlertTriangle aria-hidden size={18} />
    <span>{message}</span>
    {recovery !== undefined && <button className="outline-btn" onClick={() =>
      download(recovery, 'Questline-original.json')}>Download original</button>}
    {warning && warning !== blockedMessage && warning !== conflictMessage &&
      <button className="outline-btn" onClick={flushSave}>Retry</button>}
    {warning && <ExportSave />}
    <button aria-label="Dismiss save notice" onClick={() => {
      dismiss(message)
      useGame.setState({ recovery: undefined })
    }}><X size={18} /></button>
  </section>
}

export class ErrorBoundary extends Component<{ children: ReactNode; area?: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <section className="box recovery-panel" role="alert">
      <AlertTriangle aria-hidden size={24} />
      <h2>{this.props.area ?? 'Questline'} couldn’t open</h2>
      <p>Download your progress before resetting. Reset removes your local maps, profile and chats.</p>
      <div>
        <button className="black" onClick={() => location.reload()}>Reload</button>
        <ExportSave label="Download my save (JSON)" />
        <button className="outline-btn" onClick={() => {
          if (!window.confirm('Reset all local maps, profile, proofs and chats? This cannot be undone.')) return
          useGame.getState().reset()
          this.setState({ failed: false })
        }}>Reset data</button>
      </div>
    </section>
  }
}
