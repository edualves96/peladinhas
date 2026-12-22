import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { clearCache } from '@/lib/queryClient'
import { forgetSavedSession, savedSession, supabase } from '@/lib/supabase'

type AuthState = {
  session: Session | null
  loading: boolean
  signOut: () => Promise<void>
}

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
    // 'local' only ends the session on this device. Without signal that can take half a minute,
    // so after a moment the saved login is deleted here.
    await Promise.race([supabase.auth.signOut({ scope: 'local' }), new Promise((resolve) => setTimeout(resolve, 2000))])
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
