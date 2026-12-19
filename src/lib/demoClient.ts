import type { Session, User } from '@supabase/supabase-js'
import type { Database } from './database.types'

// Demo build only: a stand-in for the Supabase client that keeps everything in this browser,
// so the app can be shown without a server. It covers exactly the calls the app makes today
// (code login, sign-out, read and save the profile). Any email and any 6-digit code work.

type Profile = Database['public']['Tables']['profiles']['Row']
type ProfileInsert = Database['public']['Tables']['profiles']['Insert']
type AuthListener = (event: string, session: Session | null) => void

type DemoStore = {
  signedInAs: string | null
  users: Record<string, string>
  profiles: Record<string, Profile>
}

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>

export const DEMO_STORAGE_KEY = 'peladinhas-demo'
export const SAMPLE_EMAIL = 'demo@peladinhas.app'
const SAMPLE_USER_ID = '00000000-0000-4000-8000-000000000001'
const FAKE_DELAY_MS = 400

function sampleStore(): DemoStore {
  const now = new Date().toISOString()
  return {
    signedInAs: SAMPLE_EMAIL,
    users: { [SAMPLE_EMAIL]: SAMPLE_USER_ID },
    profiles: {
      [SAMPLE_USER_ID]: {
        id: SAMPLE_USER_ID,
        display_name: 'Jogador Demo',
        position: 'mid',
        locale: 'pt-PT',
        created_at: now,
        updated_at: now,
      },
    },
  }
}

export function createDemoClient(storage: DemoStorage = window.localStorage, delayMs = FAKE_DELAY_MS) {
  const listeners = new Set<AuthListener>()
  const wait = () => new Promise((resolve) => setTimeout(resolve, delayMs))

  function load(): DemoStore {
    const raw = storage.getItem(DEMO_STORAGE_KEY)
    if (raw) {
      try {
        return JSON.parse(raw) as DemoStore
      } catch {
        // Unreadable: start again from the sample player.
      }
    }
    const fresh = sampleStore()
    save(fresh)
    return fresh
  }

  function save(store: DemoStore) {
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store))
  }

  function sessionFor(store: DemoStore): Session | null {
    const email = store.signedInAs
    const id = email ? store.users[email] : undefined
    if (!email || !id) return null
    const user = { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } as User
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

  const auth = {
    async getSession() {
      return { data: { session: sessionFor(load()) }, error: null }
    },
    onAuthStateChange(callback: AuthListener) {
      listeners.add(callback)
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } }
    },
    async signInWithOtp(_params: { email: string; options?: { shouldCreateUser?: boolean } }) {
      await wait()
      return { data: { user: null, session: null }, error: null }
    },
    async verifyOtp({ email, token }: { email: string; token: string; type: 'email' }) {
      await wait()
      if (!/^\d{6}$/.test(token)) {
        return { data: { user: null, session: null }, error: { name: 'AuthApiError', message: 'Invalid code', status: 403, code: 'otp_expired' } }
      }
      const store = load()
      store.users[email] ??= crypto.randomUUID()
      store.signedInAs = email
      save(store)
      const session = sessionFor(store)
      emit('SIGNED_IN', session)
      return { data: { user: session?.user ?? null, session }, error: null }
    },
    async signOut(_options?: { scope?: 'local' | 'global' | 'others' }) {
      const store = load()
      store.signedInAs = null
      save(store)
      emit('SIGNED_OUT', null)
      return { error: null }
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
