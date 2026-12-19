import type { Session, User } from '@supabase/supabase-js'
import type { Database } from './database.types'

// Demo build only: a stand-in for the Supabase client that keeps everything in this browser,
// so the app can be shown without a server. It covers the calls the app makes once someone is
// in (sign-out, read and save the profile). Instead of a code login, the demo login screen
// offers two buttons: the sample player, or a new player who goes through the first-login screen.

type Profile = Database['public']['Tables']['profiles']['Row']
type ProfileInsert = Database['public']['Tables']['profiles']['Insert']
type AuthListener = (event: string, session: Session | null) => void

type DemoStore = {
  signedInAs: string | null
  profiles: Record<string, Profile>
}

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>
export type DemoClient = ReturnType<typeof createDemoClient>

// v2: the first demo stored emails; anything saved under the old key is ignored.
export const DEMO_STORAGE_KEY = 'peladinhas-demo-v2'
export const SAMPLE_USER_ID = '00000000-0000-4000-8000-000000000001'
const FAKE_DELAY_MS = 400

function sampleProfile(): Profile {
  const now = new Date().toISOString()
  return { id: SAMPLE_USER_ID, display_name: 'Jogador Demo', position: 'mid', locale: 'pt-PT', created_at: now, updated_at: now }
}

export function createDemoClient(storage: DemoStorage = window.localStorage, delayMs = FAKE_DELAY_MS) {
  const listeners = new Set<AuthListener>()
  const wait = () => new Promise((resolve) => setTimeout(resolve, delayMs))

  function load(): DemoStore {
    const raw = storage.getItem(DEMO_STORAGE_KEY)
    if (raw) {
      try {
        const store = JSON.parse(raw) as DemoStore
        if (store.profiles) return store
      } catch {
        // Unreadable: start again from the sample player.
      }
    }
    // First visit: already in, as the sample player.
    const fresh: DemoStore = { signedInAs: SAMPLE_USER_ID, profiles: { [SAMPLE_USER_ID]: sampleProfile() } }
    save(fresh)
    return fresh
  }

  function save(store: DemoStore) {
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store))
  }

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

  async function signInAs(userId: string) {
    await wait()
    const store = load()
    store.signedInAs = userId
    save(store)
    const session = sessionFor(userId)
    for (const listener of listeners) listener('SIGNED_IN', session)
    return session
  }

  const auth = {
    async getSession() {
      return { data: { session: sessionFor(load().signedInAs) }, error: null }
    },
    onAuthStateChange(callback: AuthListener) {
      listeners.add(callback)
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } }
    },
    async signOut(_options?: { scope?: 'local' | 'global' | 'others' }) {
      const store = load()
      store.signedInAs = null
      save(store)
      for (const listener of listeners) listener('SIGNED_OUT', null)
      return { error: null }
    },
    /** The sample player, "Jogador Demo", who already has a profile. */
    async signInAsSample() {
      const store = load()
      store.profiles[SAMPLE_USER_ID] ??= sampleProfile()
      save(store)
      return signInAs(SAMPLE_USER_ID)
    },
    /** A brand-new player with no profile, so the app shows the first-login screen. */
    async signInAsNewPlayer() {
      return signInAs(crypto.randomUUID())
    },
  }

  function from(_table: 'profiles') {
    return {
      select: (_columns: string) => ({
        eq: (_column: 'id', id: string) => ({
          async maybeSingle() {
            await wait()
            return { data: load().profiles[id] ?? null, error: null }
          },
        }),
      }),
      upsert: (row: ProfileInsert) => ({
        select: (_columns: string) => ({
          async single() {
            await wait()
            const store = load()
            const now = new Date().toISOString()
            const before = store.profiles[row.id]
            const profile: Profile = {
              id: row.id,
              display_name: row.display_name,
              position: row.position ?? null,
              locale: row.locale ?? before?.locale ?? 'pt-PT',
              created_at: before?.created_at ?? now,
              updated_at: now,
            }
            store.profiles[row.id] = profile
            save(store)
            return { data: profile, error: null }
          },
        }),
      }),
    }
  }

  return { auth, from }
}
