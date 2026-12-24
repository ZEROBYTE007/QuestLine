import type { CloudAdapter } from './cloud'

export interface Provider {
  authenticate(code: string | null): Promise<string | null>
  bind(actor: string): CloudAdapter
  signOut(): Promise<void>
  watch(listener: (actor: string | null) => void): () => void
  login?(): Promise<void>
  sendCode?(email: string): Promise<void>
  verifyCode?(email: string, otp: string): Promise<void>
}
