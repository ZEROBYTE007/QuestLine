import { useEffect, useRef, useState } from 'react'
import type { Provider } from '../backend/provider'

export function EmailLogin({ provider, connected }: { provider: Provider; connected: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!cooldown) return
    const timer = window.setTimeout(() => setCooldown(n => n-1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])
  useEffect(() => { if (sent && !busy) input.current?.focus() }, [sent,busy])
  async function submit(resend=false) {
    if (busy || (resend && cooldown)) return
    setMessage('')
    setBusy(true)
    try {
      if (!sent || resend) {
        await provider.sendCode!(email.trim())
        setSent(true)
        setCooldown(30)
        setCode('')
      } else {
        await provider.verifyCode!(email.trim(), code.trim())
        await connected()
      }
    } catch (err) {
      setMessage(err instanceof Error && err.message === 'RATE_LIMITED'
        ? 'Please wait a minute before trying again.'
        : sent && !resend ? 'Check the code or request a new one.' : 'Could not send a code. Check your email address and try again.')
    } finally {
      setBusy(false)
    }
  }
  return <>
    <p>{sent ? 'Enter the code sent to ' + email + '.' : 'Use an email code to add friends and join shared quests. New accounts need beta approval.'}</p>
    <form className="email-login" onSubmit={e => { e.preventDefault(); void submit() }}>
      {!sent ? <label>Email address<input type="email" autoComplete="email" required value={email}
        onChange={e => setEmail(e.target.value)} disabled={busy}/></label> :
        <label>Sign-in code<input ref={input} autoComplete="one-time-code" inputMode="numeric"
          value={code} onChange={e => setCode(e.target.value)} maxLength={12} required disabled={busy}/></label>}
      {message && <p className="problem" role="alert">{message}</p>}
      <button type="submit" className="primary" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Verify and sign in' : 'Send sign-in code'}</button>
      {sent && <div className="ql-buttons email-options">
        <button type="button" disabled={busy || !!cooldown} onClick={()=>void submit(true)}>
          {cooldown ? 'Resend in '+cooldown+'s' : 'Resend code'}
        </button>
        <button type="button" disabled={busy} onClick={() => { setCode(''); setSent(false); setMessage('') }}>Use another email</button>
      </div>}
    </form>
  </>
}
