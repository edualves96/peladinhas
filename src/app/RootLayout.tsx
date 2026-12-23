import { Outlet, useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { DemoBanner } from '@/components/DemoBanner'
import { OfflineBanner } from '@/components/OfflineBanner'
import { PrimaryButton, Splash } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthProvider'
import { DemoLoginPage } from '@/features/auth/DemoLoginPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ProfileSetupPage } from '@/features/profile/ProfileSetupPage'
import { useAlertArrivals } from '@/features/notifications/useAlertArrivals'
import { useProfile } from '@/features/profile/useProfile'
import { useDemoLiveData, useSendAnswers } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'
import { ProfileContext } from './profileContext'

/** Every screen sits inside this: offline banner, then login → first-login profile → the app. */
export function RootLayout() {
  const { session, loading } = useAuth()
  const online = useOnline()
  const invited = useRouterState({ select: (s) => s.location.pathname.startsWith('/convite/') })

  return (
    <div className="flex min-h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {IS_DEMO && <DemoBanner />}
      {!online && <OfflineBanner />}
      {loading ? <Splash /> : session ? <SignedIn userId={session.user.id} accessToken={session.access_token} /> : IS_DEMO ? <DemoLoginPage /> : <LoginPage notice={invited ? () => <InviteHint /> : undefined} />}
    </div>
  )
}

function SignedIn({ userId, accessToken }: { userId: string; accessToken: string }) {
  const { t } = useTranslation()
  useSendAnswers(userId, accessToken)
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
      {IS_DEMO ? <DemoLiveData /> : <Alerts userId={userId} />}
      <Outlet />
    </ProfileContext.Provider>
  )
}

/** Demo build: refreshes the screens when the in-browser data changes. */
function DemoLiveData() {
  useDemoLiveData()
  return null
}

/** The real app: this device's notifications, and what happens when one arrives or is tapped. */
function Alerts({ userId }: { userId: string }) {
  useAlertArrivals(userId)
  return null
}

/** Someone opened an invite link without being logged in: the invite is waiting right after. */
function InviteHint() {
  const { t } = useTranslation()
  return <p className="m-0 rounded-xl border border-accent bg-surface-2 px-3.5 py-3 text-center text-sm font-semibold text-ink">{t('login.invited')}</p>
}
