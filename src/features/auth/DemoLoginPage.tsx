import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo, PrimaryButton, quietLinkClass, SecondaryButton } from '@/components/ui'
import { confirmAndResetDemo } from '@/data/queries'
import { demoClient } from '@/lib/supabase'
import { AuthLayout } from './AuthLayout'
import { LoginPage } from './LoginPage'

/**
 * Demo build only. Two shortcuts (the sample player, or a new player already in the team), or
 * "Criar conta", which is the real login: email, code, then name and position, then a team.
 */
export function DemoLoginPage() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [account, setAccount] = useState(false)

  if (account) return <LoginPage notice={(step) => <DemoLoginNotice step={step} />} onBack={() => setAccount(false)} />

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
        <div className="mt-2 flex flex-col gap-2 border-t border-line pt-4">
          <SecondaryButton type="button" disabled={busy} onClick={() => setAccount(true)}>
            {t('demo.createAccount')}
          </SecondaryButton>
          <p className="text-center text-sm text-muted">{t('demo.createAccountHint')}</p>
        </div>
        <button
          type="button"
          onClick={() => void confirmAndResetDemo(t('profilePage.resetConfirm'), t('demo.restart'))}
          className={`${quietLinkClass} self-center`}
        >
          {t('demo.restartLong')}
        </button>
      </div>
    </AuthLayout>
  )
}

/** No email is sent in the demo: say so first, then show the "email" with the code on screen. */
function DemoLoginNotice({ step }: { step: 'email' | 'code' }) {
  const { t } = useTranslation()
  if (step === 'email') {
    return <p className="m-0 text-sm text-soft">{t('demo.emailNote')}</p>
  }
  const code = demoClient?.auth.shownCode()
  if (!code) return null
  return (
    <section aria-label={t('demo.inboxLabel')} className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-4 py-2 text-sm font-semibold">{t('demo.inboxLabel')}</div>
      <div className="px-4 py-3">
        <div className="text-sm font-semibold">{t('demo.inboxSubject')}</div>
        <div className="mt-1 font-display text-xl font-bold tracking-[0.3em] text-accent">{code}</div>
        <div className="mt-1 text-sm text-muted">{t('demo.inboxHint')}</div>
      </div>
    </section>
  )
}
