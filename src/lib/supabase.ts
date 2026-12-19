import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createDemoClient, type DemoClient } from '@/demo/client'
import { getDemoStore } from '@/demo/store'
import { IS_DEMO } from './demoMode'

function createRealClient() {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local.')
  }

  return createClient<Database>(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // We log in with a typed code, never a link, so there is nothing to read from the URL.
      detectSessionInUrl: false,
    },
  })
}

type Client = ReturnType<typeof createRealClient>

/** Only in the demo build: the stand-in that keeps everything in the browser (see demoClient.ts). */
export const demoClient: DemoClient | null = IS_DEMO ? createDemoClient(getDemoStore()) : null

export const supabase: Client = IS_DEMO ? (demoClient as unknown as Client) : createRealClient()
