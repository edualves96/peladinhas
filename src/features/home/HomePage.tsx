import { useTranslation } from 'react-i18next'
import { Card, Logo, SecondaryButton } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthProvider'
import type { Profile } from '@/features/profile/useProfile'
import { isStandalone, needsIosInstallHint } from '@/lib/device'

export function HomePage({ profile }: { profile: Profile }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const showIosHint = needsIosInstallHint(navigator.userAgent, isStandalone())

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pb-8 pt-4">
      <header className="flex items-center justify-between">
        <Logo />
      </header>

      <h1 className="mt-2 font-display text-4xl font-bold leading-none">{t('home.hello', { name: profile.display_name })}</h1>

      <Card>
        <h2 className="text-base font-semibold">{t('home.noTeamTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t('home.noTeamBody')}</p>
      </Card>

      {showIosHint && (
        <Card className="border-warn-line bg-warn-bg">
          <h2 className="text-sm font-semibold text-warn-ink">{t('install.title')}</h2>
          <p className="mt-1 text-sm text-warn-ink">{t('install.iosSteps')}</p>
        </Card>
      )}

      <div className="mt-auto pt-6">
        <SecondaryButton type="button" onClick={() => void signOut()}>
          {t('home.signOut')}
        </SecondaryButton>
      </div>
    </main>
  )
}
