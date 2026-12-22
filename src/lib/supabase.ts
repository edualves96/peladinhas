import { createClient, type Session } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createDemoClient, type DemoClient } from '@/demo/client'
import { getDemoStore } from '@/demo/store'
import { IS_DEMO } from './demoMode'

const url = import.meta.env.VITE_SUPABASE_URL
/** Where the login is saved on this device. The same name the client would choose by itself. */
const sessionKey = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : ''

/** Resolves when the browser says it has a connection, or after `max` ms: it can be wrong, or a waking phone can miss the event. */
function connection(max: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      window.removeEventListener('online', done)
      resolve()
    }
    const timer = setTimeout(done, max)
    window.addEventListener('online', done)
  })
}

/**
 * Renewing the login on a pitch with little or no signal. Left alone, the client gives up after 30
 * seconds and then doesn't try again for a whole minute, and a request that hangs is never dropped.
 * Unsent answers would sit there well after the signal came back. So this keeps trying: as long as it
 * takes without signal, and for 2 minutes with one, so a screen with nothing saved can say it failed.
 */
const patientFetch: typeof fetch = async (input, init) => {
  if (!String(input).includes('/auth/v1/token?grant_type=refresh_token')) return fetch(input, init)
  let giveUpAt = Date.now() + 120_000
  for (;;) {
    try {
      return await fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(12_000) })
    } catch (error) {
      if (navigator.onLine) {
        if (init?.signal?.aborted || Date.now() > giveUpAt) throw error
        await new Promise((resolve) => setTimeout(resolve, 2000))
      } else {
        await connection(15_000)
        giveUpAt = Date.now() + 120_000
      }
    }
  }
}

function createRealClient() {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local.')
  }

  return createClient<Database>(url, key, {
    auth: {
      persistSession: true,
      storageKey: sessionKey,
      autoRefreshToken: true,
      // We log in with a typed code, never a link, so there is nothing to read from the URL.
      detectSessionInUrl: false,
    },
    global: { fetch: patientFetch },
  })
}

type Client = ReturnType<typeof createRealClient>

/** Only in the demo build: the stand-in that keeps everything in the browser (see demoClient.ts). */
export const demoClient: DemoClient | null = IS_DEMO ? createDemoClient(getDemoStore()) : null

export const supabase: Client = IS_DEMO ? (demoClient as unknown as Client) : createRealClient()

/**
 * The login saved on this device, even when it needs renewing and there's no signal to do it. The
 * client can't answer then, which would leave out someone who only wants to see tonight's game.
 * A login that really ended isn't saved any more.
 */
export function savedSession(): Session | null {
  if (IS_DEMO) return null
  try {
    const session = JSON.parse(window.localStorage.getItem(sessionKey) ?? 'null') as Session | null
    return session?.user?.id && session.refresh_token ? session : null
  } catch {
    return null
  }
}

export function forgetSavedSession() {
  if (!IS_DEMO) window.localStorage.removeItem(sessionKey)
}
