import { useEffect, useRef, useState } from 'react'
import type { Provider } from '../backend/provider'
import type { CloudAdapter, CloudSession } from '../backend/cloud'
import type { MapSnapshot } from '../backend/contracts'

export const errors: Record<string, string> = {
  REJECTED: 'Your beta request was declined. Contact the Questline administrator for a review.',
  SUSPENDED: 'Your access is suspended. Contact the Questline administrator for help.',
  REVOKED: 'Your beta access has been revoked. Contact the Questline administrator to request access again.',
  CONFIG: 'Online access is not configured. Check the deployment settings.',
  CALLBACK: 'Sign-in was cancelled or the link expired. Try again in the same browser.',
  SIGN_IN_REQUIRED: 'Your session changed. Sign in again to continue.',
  AUTH_FAILED: 'Could not start Google sign-in. Check your connection and try again.',
  SIGN_OUT_FAILED: 'Sign-out could not be confirmed. Reconnect and try signing out again.',
  FORBIDDEN:
    'Your account needs beta approval. Ask the Questline administrator to approve your login, then check again.',
  NETWORK: 'Could not reach Questline. Check your connection and refresh before making another change.',
  INVALID_PROFILE: 'Use a name of up to 32 characters and a handle of 3–24 letters, numbers or underscores.',
  HANDLE_TAKEN: 'That handle is taken. Choose another one.',
  STALE_VERSION: 'Another session made a change. The latest version is shown. Review it before trying again.',
  MAP_LOCKED: 'This roadmap is paused, archived or has not started yet.',
  NOT_FOUND: 'That roadmap is no longer available.',
  INVALID_PROOF: 'Check the evidence type and try again.',
  PROOF_REQUIRED: 'Add evidence before completing this challenge.',
  RATE_LIMITED: 'Too many changes in a short time. Wait a minute, then try again.',
  UNKNOWN_ITEM: 'This server needs the companion catalog update before you can equip a new cat.',
}
const reason = (error: unknown) => (error instanceof Error ? error.message : 'REQUEST_FAILED')
type View = { account: CloudSession; map?: MapSnapshot }

export function useSession(provider: Provider, code: string | null) {
  const [view, setView] = useState<View>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [signedIn, setSignedIn] = useState(false)
  const [admin, setAdmin] = useState(false)
  const current = useRef<CloudAdapter | null>(null)
  const generation = useRef(0)

  function clear() {
    generation.current++
    current.current?.close()
    current.current = null
    setView(undefined)
    setError('')
    setSignedIn(false)
    setAdmin(false)
  }

  async function connect(callback: string | null) {
    clear()
    const id = generation.current
    setBusy(true)
    try {
      const actor = await provider.authenticate(callback)
      if (generation.current !== id || !actor) return
      setSignedIn(true)
      const api = provider.bind(actor)
      current.current = api
      if (provider.sendCode) {
        const rights = await api.access()
        if (generation.current !== id) return
        if (rights.state !== 'approved') throw Error(rights.state === 'pending' ? 'FORBIDDEN' : rights.state.toUpperCase())
        setAdmin(rights.admin)
      }
      const account = await api.bootstrap()
      if (generation.current === id) setView({ account })
    } catch (err) {
      if (generation.current === id) setError(reason(err))
    } finally {
      if (generation.current === id) setBusy(false)
    }
  }

  useEffect(() => {
    void connect(code)
    const unsubscribe = provider.watch(actor => {
      if (!actor) {
        clear()
        setBusy(false)
      } else if (current.current && actor !== current.current.playerId) {
        clear()
        setBusy(false)
        setError('SIGN_IN_REQUIRED')
      }
    })
    // Never restore an earlier account from the browser's back/forward cache.
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void connect(null)
    }
    window.addEventListener('pageshow', restore)
    return () => {
      unsubscribe()
      window.removeEventListener('pageshow', restore)
      generation.current++
      current.current?.close()
    }
  }, [])

  async function signOut() {
    const api = current.current
    clear()
    setBusy(true)
    try {
      await (api ? api.signOut() : provider.signOut())
    } catch {
      setSignedIn(true)
      setError('SIGN_OUT_FAILED')
    } finally {
      setBusy(false)
    }
  }

  async function signIn() {
    setBusy(true)
    setError('')
    try {
      await provider.login!()
    } catch {
      setError('AUTH_FAILED')
      setBusy(false)
    }
  }

  async function run(action: (api: CloudAdapter) => Promise<View>) {
    const api = current.current
    if (!api || busy) return false
    setBusy(true)
    setError('')
    try {
      const next = await action(api)
      if (current.current !== api) return false
      setView(next)
      return true
    } catch (err) {
      if (current.current !== api) return false
      const message = reason(err)
      if (message === 'STALE_VERSION' || message === 'NOT_FOUND') {
        await connect(null)
        setError((previous) => previous || message)
      } else {
        if (['FORBIDDEN', 'SIGN_IN_REQUIRED', 'NETWORK', 'REQUEST_FAILED'].includes(message)) setView(undefined)
        setError(message)
      }
      return false
    } finally {
      if (current.current === api) setBusy(false)
    }
  }

  return {view, error, busy, signedIn, admin, current, connect, signOut, signIn, run}
}
