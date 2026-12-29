import { useRouterState } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthLayout } from './AuthLayout'
import { SiteLinks } from '@/components/SiteLinks'
import { ErrorText, Logo, PrimaryButton, TextInput } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { useOnline } from '@/lib/useOnline'
import { isValidEmail, normaliseEmail, onlyDigits } from '@/lib/validation'
import { authErrorKey } from './authErrors'

const RESEND_SECONDS = 60

/**
 * What the app is, below the login of the home page. The text is in index.html, so that it can be read without running
 * the app. Not on an invite, where people came for something else, nor while they look for the code.
 */
function useAboutTheApp(shown: boolean) {
  useLayoutEffect(() => {
    const about = document.getElementById('sobre')
    about?.toggleAttribute('data-shown', shown)
    return () => about?.removeAttribute('data-shown')
  }, [shown])
}

/**
 * Login with a code sent by email; a new email becomes a new account. The real app uses it with no
 * props. The demo adds a notice above the form (its "email" is shown on screen) and a way back.
 */
export function LoginPage({ notice, onBack }: { notice?: (step: 'email' | 'code') => ReactNode; onBack?: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  useAboutTheApp(useRouterState({ select: (s) => s.location.pathname === '/' }) && step === 'email')

  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => window.clearTimeout(id)
  }, [cooldown])

  async function sendCode(event?: FormEvent) {
    event?.preventDefault()
    const clean = normaliseEmail(email)
    if (!isValidEmail(clean)) {
      setError(t('login.invalidEmail'))
      return
    }
    setBusy(true)
    setError(null)
    const { error: sendError } = await supabase.auth.signInWithOtp({ email: clean, options: { shouldCreateUser: true } })
    setBusy(false)
    if (sendError) {
      setError(t(authErrorKey(sendError)))
      return
    }
    setEmail(clean)
    setCode('')
    setStep('code')
    setCooldown(RESEND_SECONDS)
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault()
    if (code.length !== 6) {
      setError(t('login.invalidCode'))
      return
    }
    setBusy(true)
    setError(null)
    const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    setBusy(false)
    // On success the AuthProvider receives the new session and the app moves on by itself.
    if (verifyError) setError(t(authErrorKey(verifyError)))
  }

  return (
    <AuthLayout>
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="lg:hidden">
          <Logo size={40} />
        </span>
        {/* On a computer, the title is on the left. */}
        <h1 className="m-0 text-base font-normal text-muted lg:hidden">{t('app.tagline')}</h1>
        <p className="m-0 hidden text-muted lg:block">{t('app.tagline')}</p>
      </div>

      {notice?.(step)}

      {step === 'email' ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
            {t('login.emailLabel')}
            <TextInput
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder={t('login.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {error && <ErrorText>{error}</ErrorText>}
          {!online && <p className="text-sm text-warn-ink">{t('offline.needed')}</p>}
          <PrimaryButton type="submit" disabled={busy || !online}>
            {busy ? t('login.sending') : t('login.sendCode')}
          </PrimaryButton>
          <div className="text-center text-sm text-muted">
            <p className="m-0">{t('login.hint')}</p>
            <SiteLinks pages={['/privacidade']} />
          </div>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="flex flex-col gap-4" noValidate>
          <p className="text-center text-soft">{t('login.codeSentTo', { email })}</p>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
            {t('login.codeLabel')}
            <TextInput
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(onlyDigits(e.target.value))}
              className="text-center font-display text-3xl tracking-[0.4em]"
              autoFocus
              required
            />
          </label>
          {error && <ErrorText>{error}</ErrorText>}
          {!online && <p className="text-sm text-warn-ink">{t('offline.needed')}</p>}
          <PrimaryButton type="submit" disabled={busy || !online || code.length !== 6}>
            {busy ? t('login.checking') : t('login.enter')}
          </PrimaryButton>
          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              className="min-h-11 font-semibold text-muted hover:text-ink"
              onClick={() => {
                setStep('email')
                setError(null)
              }}
            >
              {t('login.otherEmail')}
            </button>
            <button
              type="button"
              className="min-h-11 font-semibold text-accent hover:text-accent-hover disabled:text-muted"
              disabled={cooldown > 0 || busy || !online}
              onClick={() => void sendCode()}
            >
              {cooldown > 0 ? t('login.resendIn', { seconds: cooldown }) : t('login.resend')}
            </button>
          </div>
        </form>
      )}

      {onBack && (
        <button type="button" onClick={onBack} className="min-h-11 text-sm font-semibold text-muted hover:text-ink">
          {t('common.back')}
        </button>
      )}
    </AuthLayout>
  )
}
