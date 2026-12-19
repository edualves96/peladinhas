import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthLayout } from './AuthLayout'
import { Logo, PrimaryButton, SecondaryButton } from '@/components/ui'
import { confirmAndResetDemo } from '@/data/queries'
import { demoClient } from '@/lib/supabase'

/** Demo build only: no email, no code. Pick the sample player or start as a new one. */
export function DemoLoginPage() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  async function enter(as: 'sample' | 'new') {
    if (!demoClient) return
    setBusy(true)
    // On success the AuthProvider receives the new session and the app moves on by itself.
    await (as === 'sample' ? demoClient.auth.signInAsSample() : demoClient.auth.signInAsNewPlayer())
    setBusy(false)
  }

  return (
    <AuthLayout>
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="lg:hidden">
          <Logo size={40} />
        </span>
        <p className="text-muted">{t('app.tagline')}</p>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-center text-soft">{t('demo.loginIntro')}</p>
        <PrimaryButton type="button" disabled={busy} onClick={() => void enter('sample')}>
          {t('demo.enterSample')}
        </PrimaryButton>
        <SecondaryButton type="button" disabled={busy} onClick={() => void enter('new')}>
          {t('demo.enterNew')}
        </SecondaryButton>
        <p className="text-center text-sm text-muted">{t('demo.realLogin')}</p>
        <button
          type="button"
          onClick={() => confirmAndResetDemo(t('profilePage.resetConfirm'))}
          className="h-10 text-[13px] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          {t('demo.restartLong')}
        </button>
      </div>
    </AuthLayout>
  )
}
