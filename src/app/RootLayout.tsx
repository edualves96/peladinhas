import { Outlet, useRouterState } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AskBox } from '@/components/AskBox'
import { DemoBanner } from '@/components/DemoBanner'
import { OfflineBanner } from '@/components/OfflineBanner'
import { PrimaryButton, Splash } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthProvider'
import { DemoLoginPage } from '@/features/auth/DemoLoginPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ProfileSetupPage } from '@/features/profile/ProfileSetupPage'
import { useAlertArrivals } from '@/features/notifications/useAlertArrivals'
import { useProfile } from '@/features/profile/useProfile'
import { Coach } from '@/features/coach/Coach'
import { useDemoLiveData, useSendAnswers } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'
import { ProfileContext } from './profileContext'

/** Every screen sits inside this: offline banner, then login → first-login profile → the app. */
export function RootLayout() {
  const { session, loading } = useAuth()
  const online = useOnline()
  // What to say above the login to someone who opened a link without being logged in.
  const hint = useRouterState({
    select: ({ location: { pathname, search } }) => {
      if (pathname.startsWith('/convite/')) return 'login.invited'
      if (pathname.startsWith('/desafio/') || (pathname === '/equipa/nova' && 'desafio' in search)) return 'login.challenged'
      if (pathname === '/torneios' && 'convite' in search) return 'login.tournament'
      if (pathname.startsWith('/ajudar/')) return 'login.helper'
      return pathname.startsWith('/plano/') && 'pagamento' in search ? 'plan.returned' : null
    },
  })
  // A tournament's page and a team's invite to one, which anyone with the link opens. They come before knowing whether
  // there's a login, so a visitor never waits for that or sees the login.
  const isPublic = useRouterState({ select: (s) => !IS_DEMO && s.location.pathname.startsWith('/torneio/') })

  return (
    <div className="flex min-h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {IS_DEMO && <DemoBanner />}
      {!online && <OfflineBanner />}
      {isPublic ? <PublicPage userId={session?.user.id} /> : loading ? <Splash /> : session ? <SignedIn userId={session.user.id} accessToken={session.access_token} /> : IS_DEMO ? <DemoLoginPage /> : <LoginPage notice={hint ? () => <LoginHint text={hint} /> : undefined} />}
      <AskBox />
    </div>
  )
}

/** For everyone. Someone who's logged in also gets their alerts here: a captain's open this very page. */
function PublicPage({ userId }: { userId: string | undefined }) {
  return (
    <>
      {userId && <Alerts userId={userId} />}
      <Outlet />
    </>
  )
}

function SignedIn({ userId, accessToken }: { userId: string; accessToken: string }) {
  const { t } = useTranslation()
  useSendAnswers(userId, accessToken)
  // The long title of index.html is for Google. Inside the app, the name is enough.
  useEffect(() => {
    document.title = t('app.name')
  }, [t])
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
      {!IS_DEMO && <Coach userId={userId} />}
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

/**
 * An invite or a challenge, which is waiting right after the login. Or back from paying for the plan: a phone may open that in
 * its browser, where they were never logged in, and it has to be clear that the payment is safe.
 */
function LoginHint({ text }: { text: 'login.invited' | 'login.challenged' | 'login.tournament' | 'login.helper' | 'plan.returned' }) {
  const { t } = useTranslation()
  return <p className="m-0 rounded-xl border border-accent bg-surface-2 px-3.5 py-3 text-center text-sm font-semibold text-ink">{t(text)}</p>
}
