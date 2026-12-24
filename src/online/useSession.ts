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
    'Ask a Questline administrator to approve your account. This page checks automatically while it’s open.',
  NETWORK: 'Could not reach Questline. Check your connection and refresh before making another change.',
  INVALID_PROFILE: 'Use a name of up to 32 characters and a username of 3–24 letters, numbers or underscores.',
  HANDLE_RESERVED: 'That username is reserved. Choose another one.',
  HANDLE_TAKEN: 'That username is taken. Choose another one.',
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
  const connecting = useRef(false)

  function clear() {
    generation.current++
    current.current?.close()
    current.current = null
    connecting.current = false
    setView(undefined)
    setError('')
    setSignedIn(false)
    setAdmin(false)
  }

  async function connect(callback: string | null) {
    clear()
    connecting.current = true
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
      if (generation.current === id) {connecting.current=false; setBusy(false)}
    }
  }

  useEffect(() => {
    void connect(code)
    const unsubscribe = provider.watch(actor => {
      if (!actor) {
        clear()
        setBusy(false)
      } else if (!current.current && !connecting.current) {
        void connect(null)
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

  // Keep the form steady while waiting for a beta decision. Only a confirmed
  // change should restart authentication and the normal access checks.
  useEffect(() => {
    const api = current.current
    if (!api || !provider.sendCode || view || busy || !signedIn || error !== 'FORBIDDEN') return
    let stopped = false
    let checking = false
    const check = async () => {
      if (checking || document.hidden || !navigator.onLine || current.current !== api) return
      checking = true
      try {
        const rights = await api.access()
        if (!stopped && current.current === api && rights.state !== 'pending') void connect(null)
      } catch (err) {
        if (!stopped && current.current === api && reason(err) === 'SIGN_IN_REQUIRED') void connect(null)
      } finally { checking = false }
    }
    const timer = window.setInterval(check, 15000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [provider, signedIn, view, busy, error])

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
        if (['FORBIDDEN', 'SIGN_IN_REQUIRED', 'REQUEST_FAILED'].includes(message)) setView(undefined)
        setError(message)
      }
      return false
    } finally {
      if (current.current === api) setBusy(false)
    }
  }

  function syncIdentity(actor:string, identity:{handle:string;display_name:string}) {
    setView(v=>v?.account.profile.user_id===actor
      ? {...v,account:{...v.account,profile:{...v.account.profile,...identity}}}
      : v)
  }
  return {syncIdentity,view, error, busy, signedIn, admin, current, connect, signOut, signIn, run}
}
