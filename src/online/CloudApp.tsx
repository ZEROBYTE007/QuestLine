import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Cloud, LogOut, RefreshCw } from 'lucide-react'
import type { Provider } from '../backend/provider'
import { NewMap } from './NewMap'
import { EmailLogin } from './EmailLogin'
import type { CloudAdapter, CloudSession } from '../backend/cloud'
import type { MapSnapshot } from '../backend/contracts'
import { Account, Roadmap } from './Player'
import { OnlineCompanion } from './OnlineCompanion'
import '@fontsource-variable/inter/index.css'
import './cloud.css'

const errors: Record<string, string> = {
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

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="cloud">
      <header>
        <div className="brand">
          <img src="./face.png" alt="" />
          Questline
        </div>
        <a href={location.pathname}>
          <ArrowLeft /> Back to local app
        </a>
      </header>
      {children}
    </main>
  )
}

function Session({ provider, code }: { provider: Provider; code: string | null }) {
  const [view, setView] = useState<View>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [signedIn, setSignedIn] = useState(false)
  const current = useRef<CloudAdapter | null>(null)
  const generation = useRef(0)

  function clear() {
    generation.current++
    current.current?.close()
    current.current = null
    setView(undefined)
    setError('')
    setSignedIn(false)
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

  const problem = error && (
    <p className="problem" role="alert">
      {errors[error] ?? 'Unable to load your account. Try refreshing.'}
    </p>
  )
  const leave = (
    <button disabled={busy} onClick={signOut}>
      <LogOut /> Sign out
    </button>
  )
  if (!view)
    return (
      <section className="gate">
        <div className="landscape" />
        <div className="gate-body">
          <span className="eyebrow">
            <Cloud /> Questline Online · Beta
          </span>
          <h1>
            {busy
              ? 'Connecting…'
              : signedIn
                ? error === 'FORBIDDEN'
                  ? 'Approval needed'
                  : 'Check your session'
                : 'Your online profile'}
          </h1>
          {problem}
          {!busy &&
            (signedIn ? (
              <>
                <button className="primary" onClick={() => connect(null)}>
                  Check again <RefreshCw />
                </button>
                {leave}
              </>
            ) : provider.sendCode ? (
              <EmailLogin provider={provider} connected={() => connect(null)} />
            ) : (
              <>
                <p>
                  Sign in with an approved Google account to see your roadmaps and progress on another device.
                </p>
                <button className="primary" onClick={signIn}>
                  Continue with Google
                </button>
                {error && <button onClick={() => connect(null)}>Check existing session</button>}
              </>
            ))}
          <small role="status">
            Your local and demo saves stay on this device. Signing in does not upload them.
          </small>
        </div>
      </section>
    )

  return (
    <>
      <div className="tools">
        <span className="eyebrow">
          <Cloud /> Online beta
        </span>
        <button
          disabled={busy}
          onClick={() =>
            run(async (api) => ({
              account: await api.bootstrap(),
              map: view.map && (await api.fetchMap(view.map.graph.id)),
            }))
          }
        >
          <RefreshCw /> Refresh
        </button>
        {leave}
      </div>
      {problem}
      <div aria-busy={busy}>
        <Account
          account={view.account}
          busy={busy}
          onSave={(name, handle) =>
            run(async (api) => ({
              account: await api.saveProfile(view.account.profile, name, handle),
              map: view.map,
            }))
          }
        />
        {view.account.player && <OnlineCompanion
          key={view.account.profile.user_id + '/' + view.account.profile.cat_style.coat}
          profile={view.account.profile}
          busy={busy}
          equip={name => run(async api => ({ account: await api.equipCompanion(name), map: view.map }))}
        />}
        {provider.sendCode && !view.map && <NewMap busy={busy} create={(title, category, tasks) =>
          run(async api => {
            const map = await api.createMap(title, category, tasks)
            return { account: await api.bootstrap(), map }
          })}/>}
        <Roadmap
          view={view}
          busy={busy}
          open={(id) =>
            run(async (api) => ({ account: view.account, map: id ? await api.fetchMap(id) : undefined }))
          }
          change={(command, done) =>
            run(async (api) => {
              const map = await (done ? api.completeTask(command) : api.reopenTask(command))
              return { map, account: await api.bootstrap() }
            })
          }
        />
      </div>
    </>
  )
}

export async function mount(code: string | null) {
  document.title = 'Questline · Online profile'
  const root = createRoot(document.getElementById('root')!)
  try {
    const provider = import.meta.env.VITE_QL_AWS_URL
      ? (await import('../backend/aws')).awsProvider()
      : (await import('../backend/session')).legacyProvider()
    root.render(
      <Shell>
        <Session provider={provider} code={code} />
      </Shell>,
    )
  } catch {
    root.render(
      <Shell>
        <p role="alert" className="problem">
          {errors.CONFIG}
        </p>
      </Shell>,
    )
  }
}
