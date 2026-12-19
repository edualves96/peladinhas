import type { Session, User } from '@supabase/supabase-js'
import { addNewPlayer, SAMPLE_USER_ID } from './seed'
import { type DemoStore } from './store'
import type { Profile } from './types'
import type { Database } from '@/lib/database.types'

// Demo build only: a stand-in for the Supabase client, on top of the demo store. It covers the
// calls the app shell makes (session, sign-out, read and save the profile). Instead of a code
// login, the demo login screen offers the sample player or a new player.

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

  async function signInAs(userId: string, prepare?: () => void) {
    await wait()
    store.write((state) => {
      prepare?.()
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
    /** The sample player, "Jogador Demo": admin and captain of Quintas FC. */
    async signInAsSample() {
      return signInAs(SAMPLE_USER_ID)
    },
    /** A brand-new player who joins Quintas FC as a plain member, then sets up their profile. */
    async signInAsNewPlayer() {
      const id = crypto.randomUUID()
      return signInAs(id, () => addNewPlayer(store.read().db, id, store.now()))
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
