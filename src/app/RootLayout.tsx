import { Outlet } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { DemoBanner } from '@/components/DemoBanner'
import { OfflineBanner } from '@/components/OfflineBanner'
import { PrimaryButton, Splash } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthProvider'
import { DemoLoginPage } from '@/features/auth/DemoLoginPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ProfileSetupPage } from '@/features/profile/ProfileSetupPage'
import { useProfile } from '@/features/profile/useProfile'
import { useDemoLiveData } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'
import { ProfileContext } from './profileContext'

/** Every screen sits inside this: offline banner, then login → first-login profile → the app. */
export function RootLayout() {
  const { session, loading } = useAuth()
  const online = useOnline()

  return (
    <div className="flex min-h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {IS_DEMO && <DemoBanner />}
      {!online && <OfflineBanner />}
      {loading ? <Splash /> : session ? <SignedIn userId={session.user.id} /> : IS_DEMO ? <DemoLoginPage /> : <LoginPage />}
    </div>
  )
}

function SignedIn({ userId }: { userId: string }) {
  const { t } = useTranslation()
  const profile = useProfile(userId)

  if (profile.isPending) return <Splash />
  if (profile.isError && !profile.data) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-5 text-center">
        <p className="text-soft">{t('profile.loadError')}</p>
        <PrimaryButton type="button" onClick={() => void profile.refetch()}>
          {t('profile.retry')}
        </PrimaryButton>
      </main>
    )
  }
  if (!profile.data) return <ProfileSetupPage userId={userId} />

  return (
    <ProfileContext.Provider value={profile.data}>
      {IS_DEMO && <DemoLiveData />}
      <Outlet />
    </ProfileContext.Provider>
  )
}

/** Demo build: refreshes the screens when the in-browser data changes. */
function DemoLiveData() {
  useDemoLiveData()
  return null
}
