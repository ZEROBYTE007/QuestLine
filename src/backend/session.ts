import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CloudAdapter, type Transport } from './cloud'

type Config = { url: string; key: string }

export function configuration(url: string, key: string, page: string): Config {
  function endpoint(input: string) {
    const value = new URL(input)
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(value.hostname)
    if (value.protocol !== 'https:' && !(local && value.protocol === 'http:')) throw Error('CONFIG')
    if (value.username || value.password) throw Error('CONFIG')
    return value
  }
  try {
    endpoint(page)
    const server = endpoint(url)
    if (server.href !== server.origin + '/' || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) throw Error()
    return { url: server.origin, key }
  } catch {
    throw Error('CONFIG')
  }
}

export function authClient(config: Config) {
  return createClient(config.url, config.key, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
  })
}

export async function login(client: SupabaseClient, location: URL) {
  const redirectTo = location.origin + location.pathname + '?online=callback'
  const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
  if (error) throw Error('AUTH_FAILED')
}

// null = ordinary load, empty string = cancelled or malformed redirect.
export async function authenticate(client: SupabaseClient, code: string | null): Promise<string | null> {
  if (code !== null) {
    if (!code) throw Error('CALLBACK')
    const { error } = await client.auth.exchangeCodeForSession(code)
    if (error) throw Error('CALLBACK')
  }
  const session = await client.auth.getSession()
  if (session.error) throw Error('AUTH_FAILED')
  if (!session.data.session) return null
  const { data, error } = await client.auth.getUser()
  if (error || !data.user || data.user.is_anonymous || data.user.id !== session.data.session.user.id) {
    throw Error(error && !error.status ? 'NETWORK' : 'SIGN_IN_REQUIRED')
  }
  return data.user.id
}

export async function signOutHere(client: SupabaseClient) {
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw Error('SIGN_OUT_FAILED')
}

function fail(error: { code: string; message: string }, status: number): never {
  if (!status || status >= 500) throw Error('NETWORK')
  if (status === 401) throw Error('SIGN_IN_REQUIRED')
  if (status === 403) throw Error('FORBIDDEN')
  if (error.code === 'PGRST202') throw Error('PGRST202')
  throw Error(/^[A-Z_]+$/.test(error.message) ? error.message : 'REQUEST_FAILED')
}

export function bindAccount(client: SupabaseClient, config: Config, actor: string) {
  // Bind the bearer token at dispatch. An old tab must never send an in-flight
  // edit with the new account's token, even before auth events reach React.
  const scoped = createClient(config.url, config.key, {
    accessToken: async () => {
      const { data, error } = await client.auth.getSession()
      if (error || data.session?.user.id !== actor) throw Error('SIGN_IN_REQUIRED')
      return data.session.access_token
    },
  })
  const api: Transport = {
    async rpc(name, args) {
      const { data, error, status } = await scoped.rpc(name, args).abortSignal(AbortSignal.timeout(15000))
      if (error) fail(error, status)
      return data
    },
    async profileOnly() {
      const profile = await scoped
        .from('profiles')
        .select('user_id,handle,display_name,player_code,cat_style')
        .eq('user_id', actor)
        .abortSignal(AbortSignal.timeout(15000))
        .maybeSingle()
      if (profile.error) fail(profile.error, profile.status)
      if (!profile.data) throw Error('FORBIDDEN')
      const prefs = await scoped
        .from('preferences')
        .select('goal,visibility,timezone,allow_invites,show_presence,settings')
        .eq('user_id', actor)
        .abortSignal(AbortSignal.timeout(15000))
        .maybeSingle()
      if (prefs.error) fail(prefs.error, prefs.status)
      if (!prefs.data) throw Error('FORBIDDEN')
      return { profile: profile.data, preferences: prefs.data, maps: [], player: null }
    },
    signOut: () => signOutHere(client),
  }
  return new CloudAdapter(actor, api)
}

export function legacyProvider(): import('./provider').Provider {
  const config = configuration(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, location.href)
  const client = authClient(config)
  return {
    authenticate: code => authenticate(client, code),
    bind: actor => bindAccount(client, config, actor),
    login: () => login(client, new URL(location.href)),
    signOut: () => signOutHere(client),
    watch(listener) {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') listener(null)
        else if (event === 'SIGNED_IN' && session) listener(session.user.id)
      })
      return () => data.subscription.unsubscribe()
    },
  }
}
