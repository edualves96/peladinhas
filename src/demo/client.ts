import type { Session, User } from '@supabase/supabase-js'
import { addNewPlayer, addPrefs, SAMPLE_USER_ID } from './seed'
import { type DemoStore } from './store'
import type { DemoState, Profile } from './types'
import type { Database } from '@/lib/database.types'

// Demo build only: a stand-in for the Supabase client, on top of the demo store. It covers the
// calls the app shell makes: session, code login, sign-out, read and save the profile.
// No email is ever sent: the login code is made up here and shown on screen (see shownCode).
// The demo login screen also has two shortcuts, the sample player and a new player.

type ProfileInsert = Database['public']['Tables']['profiles']['Insert']
type AuthListener = (event: string, session: Session | null) => void

export type DemoClient = ReturnType<typeof createDemoClient>
export { SAMPLE_USER_ID }

export function createDemoClient(store: DemoStore, delayMs = 300) {
  const listeners = new Set<AuthListener>()
  const wait = () => new Promise((resolve) => setTimeout(resolve, delayMs))

  function sessionFor(userId: string | null): Session | null {
    if (!userId) return null
    const user = { id: userId, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } as User
    return {
      access_token: 'demo',
      refresh_token: 'demo',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    }
  }

  function emit(event: string, session: Session | null) {
    for (const listener of listeners) listener(event, session)
  }

  /** The code "sent" to the email being used to log in. */
  let pending: { email: string; code: string } | null = null

  async function signInAs(userId: string, prepare?: (state: DemoState) => void) {
    await wait()
    store.write((state) => {
      prepare?.(state)
      state.signedInAs = userId
    })
    const session = sessionFor(userId)
    emit('SIGNED_IN', session)
    return session
  }

  const auth = {
    async getSession() {
      return { data: { session: sessionFor(store.read().signedInAs) }, error: null }
    },
    onAuthStateChange(callback: AuthListener) {
      listeners.add(callback)
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } }
    },
    async signOut(_options?: { scope?: 'local' | 'global' | 'others' }) {
      store.write((state) => {
        state.signedInAs = null
      })
      emit('SIGNED_OUT', null)
      return { error: null }
    },
    /** "Sends" a login code. Same call as the real app's, but the code only appears on screen. */
    async signInWithOtp({ email }: { email: string; options?: { shouldCreateUser?: boolean } }) {
      await wait()
      pending = { email, code: String(Math.floor(100000 + Math.random() * 900000)) }
      return { data: { user: null, session: null }, error: null }
    },
    /** The code to show for this login attempt, or null once it's been used. */
    shownCode: () => pending?.code ?? null,
    /** Only the code shown works. An email that's been used before opens the same account again. */
    async verifyOtp({ email, token }: { email: string; token: string; type: 'email' }) {
      if (!pending || pending.email !== email || pending.code !== token) {
        await wait()
        return { data: { user: null, session: null }, error: { name: 'AuthApiError', message: 'Invalid code', status: 403, code: 'otp_expired' } }
      }
      pending = null
      const id = store.read().accounts?.[email] ?? crypto.randomUUID()
      const session = await signInAs(id, (state) => {
        state.accounts = { ...state.accounts, [email]: id }
        addPrefs(state.db, id)
      })
      return { data: { user: session?.user ?? null, session }, error: null }
    },
    /** The sample player, "Jogador Demo": admin and captain of Quintas FC. */
    async signInAsSample() {
      return signInAs(SAMPLE_USER_ID)
    },
    /** A brand-new player who joins Quintas FC as a plain member, then sets up their profile. */
    async signInAsNewPlayer() {
      const id = crypto.randomUUID()
      return signInAs(id, (state) => void addNewPlayer(state.db, id, store.now()))
    },
  }

  function from(_table: 'profiles') {
    return {
      select: (_columns: string) => ({
        eq: (_column: 'id', id: string) => ({
          async maybeSingle() {
            await wait()
            return { data: store.read().db.profiles[id] ?? null, error: null }
          },
        }),
      }),
      upsert: (row: ProfileInsert) => ({
        select: (_columns: string) => ({
          async single() {
            await wait()
            const profile = store.write((state) => {
              const before = state.db.profiles[row.id]
              const now = store.now().toISOString()
              const next: Profile = {
                id: row.id,
                display_name: row.display_name,
                position: row.position ?? null,
                locale: row.locale ?? before?.locale ?? 'pt-PT',
                email_alerts: true,
                created_at: before?.created_at ?? now,
                updated_at: now,
              }
              state.db.profiles[row.id] = next
              return next
            })
            return { data: profile, error: null }
          },
        }),
      }),
    }
  }

  return { auth, from }
}
