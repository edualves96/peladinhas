import { useRouterState } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AuthLayout } from './AuthLayout'
import { Field, focusWrong } from '@/components/fields'
import { SiteLinks } from '@/components/SiteLinks'
import { Logo, PrimaryButton, quietLinkClass, TextInput, textLinkClass } from '@/components/ui'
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

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    const form = event?.currentTarget
    event?.preventDefault()
    const clean = normaliseEmail(email)
    if (!isValidEmail(clean)) {
      setError(t('login.invalidEmail'))
      if (form) focusWrong(form)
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

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget
    event.preventDefault()
    if (code.length !== 6) {
      setError(t('login.invalidCode'))
      return
    }
    setBusy(true)
    setError(null)
    const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    // On success the AuthProvider receives the new session and the app moves on by itself.
    if (!verifyError) return setBusy(false)
    // On screen first, so that the field is already marked as wrong.
    flushSync(() => {
      setBusy(false)
      setError(t(authErrorKey(verifyError)))
    })
    focusWrong(form)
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
          <Field label={t('login.emailLabel')} error={error}>
            {(input) => <TextInput type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder={t('login.emailPlaceholder')} value={email} onChange={(e) => setEmail(e.target.value)} required {...input} />}
          </Field>
          {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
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
          <p className="m-0 break-words text-center text-base text-soft">{t('login.codeSentTo', { email })}</p>
          <Field label={t('login.codeLabel')} error={error}>
            {(input) => (
              <TextInput
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(onlyDigits(e.target.value))}
                className="text-center font-display text-xl tracking-[0.4em]"
                autoFocus
                required
                {...input}
              />
            )}
          </Field>
          {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
          <PrimaryButton type="submit" disabled={busy || !online || code.length !== 6}>
            {busy ? t('login.checking') : t('login.enter')}
          </PrimaryButton>
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className={quietLinkClass}
              onClick={() => {
                setStep('email')
                setError(null)
              }}
            >
              {t('login.otherEmail')}
            </button>
            <button
              type="button"
              className={textLinkClass}
              disabled={cooldown > 0 || busy || !online}
              onClick={() => void sendCode()}
            >
              {cooldown > 0 ? t('login.resendIn', { seconds: cooldown }) : t('login.resend')}
            </button>
          </div>
        </form>
      )}

      {onBack && (
        <button type="button" onClick={onBack} className={`${quietLinkClass} self-center`}>
          {t('common.back')}
        </button>
      )}
    </AuthLayout>
  )
}
