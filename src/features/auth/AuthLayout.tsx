import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { InstallButton } from '@/components/InstallButton'
import { Logo } from '@/components/ui'

/**
 * The login screens. Phones: just the form. Computers: a short intro to the app on the left,
 * with "Instalar app", and the form in a card on the right.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const points = [t('auth.point1'), t('auth.point2'), t('auth.point3')]
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center gap-16 px-5 py-10 lg:px-10">
      <section aria-labelledby="hero" className="hidden flex-1 flex-col gap-6 lg:flex">
        <Logo size={40} />
        <h1 id="hero" className="m-0 font-display text-6xl font-bold leading-none">
          {t('auth.heroTitle')}
        </h1>
        <p className="m-0 max-w-md text-lg leading-relaxed text-soft">{t('auth.heroText')}</p>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {points.map((point) => (
            <li key={point} className="flex items-start gap-3 text-[15px] text-ink">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-bg" aria-hidden="true">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              </span>
              {point}
            </li>
          ))}
        </ul>
        <div className="max-w-xs">
          <InstallButton />
        </div>
      </section>
      <div className="mx-auto flex w-full max-w-md flex-col gap-8 lg:mx-0 lg:rounded-[18px] lg:border lg:border-line lg:bg-surface lg:p-8">
        {children}
        <div className="lg:hidden">
          <InstallButton />
        </div>
      </div>
    </main>
  )
}
