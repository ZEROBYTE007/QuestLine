import { useState } from 'react'
import type { Provider } from '../backend/provider'

export function EmailLogin({ provider, connected }: { provider: Provider; connected: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function submit() {
    setMessage('')
    setBusy(true)
    try {
      if (!sent) {
        await provider.sendCode!(email.trim())
        setSent(true)
      } else {
        await provider.verifyCode!(email.trim(), code.trim())
        await connected()
      }
    } catch (err) {
      setMessage(err instanceof Error && err.message === 'RATE_LIMITED'
        ? 'Please wait a minute before trying again.'
        : sent ? 'Check the code or request a new one.' : 'Could not send a code. Check your email address and try again.')
    } finally {
      setBusy(false)
    }
  }
  return <>
    <p>{sent ? 'Enter the code sent to ' + email + '.' : 'Sign in or sign up with an email code. New players need approval during the private beta.'}</p>
    <form className="email-login" onSubmit={e => { e.preventDefault(); void submit() }}>
      {!sent ? <label>Email address<input type="email" autoComplete="email" required value={email}
        onChange={e => setEmail(e.target.value)} disabled={busy}/></label> :
        <label>Sign-in code<input autoFocus autoComplete="one-time-code" inputMode="numeric"
          value={code} onChange={e => setCode(e.target.value)} maxLength={12} required disabled={busy}/></label>}
      {message && <p className="problem" role="alert">{message}</p>}
      <button type="submit" className="primary" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Verify and sign in' : 'Send sign-in code'}</button>
      {sent && <button type="button" disabled={busy} onClick={() => { setCode(''); setSent(false); setMessage('') }}>Use another email or resend</button>}
    </form>
  </>
}
