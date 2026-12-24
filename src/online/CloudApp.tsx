import { useSession, errors } from './useSession'
import { FriendPanel, invitation } from './FriendPanel'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Cloud, LogOut, RefreshCw } from 'lucide-react'
import type { Provider } from '../backend/provider'
import { NewMap } from './NewMap'
import { Admin } from './Admin'
import { EmailLogin } from './EmailLogin'
import { Account, Roadmap } from './Player'
import { OnlineCompanion } from './OnlineCompanion'
import '@fontsource-variable/inter/index.css'
import './cloud.css'
import './friends.css'

const adminPage = /^\/admin\/?$/.test(location.pathname) || new URLSearchParams(location.search).get('admin') === '1'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="cloud">
      <header>
        <div className="brand">
          <img src="/face.png" alt="" />
          Questline
        </div>
        <a href="/">
          <ArrowLeft /> Back to local app
        </a>
      </header>
      {children}
    </main>
  )
}

function Session({ provider, code }: { provider: Provider; code: string | null }) {
  const {view, error, busy, signedIn, admin, current, connect, signOut, signIn, run} = useSession(provider, code)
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
                : adminPage ? 'Admin sign-in' : invitation() ? 'You’re invited' : 'Your online profile'}
          </h1>
          {invitation() && !adminPage && <p>Sign in or sign up to send a friend request to {invitation()}.</p>}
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

  if (adminPage && provider.sendCode) return <>
    <div className="tools">
      <a style={{marginRight:'auto'}} href="/?online=1"><ArrowLeft/> Online profile</a>{leave}
    </div>
    {admin && current.current ? <Admin api={current.current} /> :
      <section><h1>Admin access required</h1><p>This profile doesn’t have permission to manage players.</p></section>}
  </>
  return (
    <>
      <div className="tools">
        <span className="eyebrow">
          <Cloud /> Online beta
        </span>
        {admin && <a href="/?online=1&admin=1">Admin dashboard</a>}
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
          usernameApi={provider.sendCode ? current.current : null}
          saveError={error}
          account={view.account}
          busy={busy}
          onSave={(name, handle) =>
            run(async (api) => ({
              account: await api.saveProfile(view.account.profile, name, handle),
              map: view.map,
            }))
          }
        />
        {provider.sendCode && current.current && !view.map && <FriendPanel
          api={current.current} account={view.account} busy={busy}
          refresh={() => run(async api => ({account: await api.bootstrap()}))}/>}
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
  document.title = adminPage ? 'Questline · Admin' : 'Questline · Online profile'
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
