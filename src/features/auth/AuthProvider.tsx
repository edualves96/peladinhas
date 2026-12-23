import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { IS_DEMO } from '@/lib/demoMode'
import { turnOffPush } from '@/lib/push'
import { clearCache } from '@/lib/queryClient'
import { forgetSavedSession, savedSession, supabase } from '@/lib/supabase'

type AuthState = {
  session: Session | null
  loading: boolean
  signOut: () => Promise<void>
}

/** Waits for it to finish or fail, but never longer than this. */
const atMost = (ms: number, work: Promise<unknown>) => Promise.race([work.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, ms))])

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  // The login is saved on the device, so the app opens at once, with or without signal.
  const [session, setSession] = useState<Session | null>(savedSession)
  const [loading, setLoading] = useState(session === null)

  useEffect(() => {
    const update = (next: Session | null) => {
      // "No session" can also mean "couldn't renew it just now".
      setSession(next ?? savedSession())
      setLoading(false)
    }
    void supabase.auth.getSession().then(({ data }) => update(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => update(next))
    return () => data.subscription.unsubscribe()
  }, [])

  async function signOut() {
    // This device stops getting the alerts, while the login still lets us say so.
    if (!IS_DEMO) await atMost(2000, turnOffPush())
    // 'local' only ends the session on this device. Without signal that can take half a minute,
    // so after a moment the saved login is deleted here.
    await atMost(2000, supabase.auth.signOut({ scope: 'local' }))
    forgetSavedSession()
    setSession(null)
    await clearCache()
  }

  return <AuthContext.Provider value={{ session, loading, signOut }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
