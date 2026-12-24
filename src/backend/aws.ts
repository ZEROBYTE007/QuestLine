import { defaultStorageKey } from '@aws-amplifygen3/auth-js'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { CloudAdapter, type Transport } from './cloud'
import type { Provider } from './provider'

export function awsProvider(): Provider {
  const url = import.meta.env.VITE_QL_AWS_URL
  const key = import.meta.env.VITE_QL_AWS_KEY
  const endpoint = new URL(url)
  if (endpoint.origin !== url ||
      (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) ||
      !key) throw Error('CONFIG')

  // Adopt the previous tab's SDK session once per browser. A later sign-out
  // must never restore credentials from an old tab or a restored game save.
  const keyName = defaultStorageKey(endpoint.hostname) + ':session'
  try {
    const previous = sessionStorage.getItem(keyName)
    if (previous && !localStorage.getItem(keyName) && !localStorage.getItem(keyName + ':migrated'))
      localStorage.setItem(keyName, previous)
    if (previous || localStorage.getItem(keyName)) localStorage.setItem(keyName + ':migrated','1')
    sessionStorage.removeItem(keyName)
  } catch { /* The SDK can fall back to memory in storage-restricted browsers. */ }
  const { auth } = createClient(url, key, {
    auth: { authMode: 'token', sessionStore: 'localStorage', crossTabSync: true },
  })
  let verifying = false
  async function session() {
    const { data, error } = await auth.getSession()
    if (error) throw Error(error.status === 401 ? 'SIGN_IN_REQUIRED' : 'NETWORK')
    return data.session
  }
  async function signOut() {
    const { error } = await auth.signOut()
    if (error) throw Error('SIGN_OUT_FAILED')
  }
  return {
    async authenticate() {
      return (await session())?.user.id ?? null
    },
    watch(listener) {
      const check = () => {
        if (!document.hidden && navigator.onLine) void session().then(
          s => listener(s?.user.id ?? null),
          error => { if (error instanceof Error && error.message === 'SIGN_IN_REQUIRED') listener(null) },
        )
      }
      document.addEventListener('visibilitychange', check)
      const unsubscribe = auth.$store.subscribe(state => {
        if (!verifying && !state.isPending && !state.isRefetching && !state.error)
          listener(state.data?.user.id ?? null)
      })
      return () => {
        unsubscribe()
        document.removeEventListener('visibilitychange', check)
      }
    },
    async sendCode(email) {
      const { error } = await auth.emailOtp.sendVerificationOtp({ email })
      if (error) throw Error(error.status === 429 ? 'RATE_LIMITED' : 'EMAIL_FAILED')
    },
    async verifyCode(email, otp) {
      verifying = true
      const { data, error } = await auth.signIn.emailOtp({ email, otp }).finally(()=>{verifying=false})
      if (error || !data.session) throw Error(error?.status === 429 ? 'RATE_LIMITED' : 'INVALID_CODE')
      try {localStorage.setItem(keyName + ':migrated','1')} catch { /* private browsing */ }
    },
    signOut,
    bind(actor) {
      const scoped = createClient(url, key, {
        webTokenProvider: async () => {
          const signedIn = await session()
          if (!signedIn || signedIn.user.id !== actor) throw Error('SIGN_IN_REQUIRED')
          return signedIn.access_token
        },
      })
      const api: Transport = {
        async rpc(name, args) {
          const { data, error, status } = await scoped.rpc(name, args).abortSignal(AbortSignal.timeout(15000))
          if (!error) return data
          if (status === 401) throw Error('SIGN_IN_REQUIRED')
          if (status === 403) throw Error('FORBIDDEN')
          if (status === 429) throw Error('RATE_LIMITED')
          if (!status || status >= 500) throw Error('NETWORK')
          throw Error(/^[A-Z_]+$/.test(error.message) ? error.message : 'REQUEST_FAILED')
        },
        async profileOnly() { throw Error('MIGRATIONS_REQUIRED') },
        signOut,
      }
      return new CloudAdapter(actor, api)
    },
  }
}
