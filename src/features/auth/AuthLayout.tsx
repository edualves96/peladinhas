import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { InstallButton } from '@/components/InstallButton'
import { SiteLinks } from '@/components/SiteLinks'
import { Logo } from '@/components/ui'
import { IS_DEMO } from '@/lib/demoMode'

/** The pages that explain the app, for whoever arrives without knowing it. */
const ABOUT = ['/futebol-5', '/organizar-torneio-futebol-5', '/sorteio-de-equipas'] as const
const ABOUT_STYLE = 'text-sm font-semibold text-accent'

/**
 * The login screens. Phones: the form, with a line about the app below it. Computers: a short intro to the app on the
 * left, with "Instalar app", and the form in a card on the right.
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
        <SiteLinks pages={[...ABOUT]} className={`lg:justify-start ${ABOUT_STYLE}`} />
      </section>
      <div className="mx-auto flex w-full max-w-md flex-col gap-8 lg:mx-0 lg:rounded-[18px] lg:border lg:border-line lg:bg-surface lg:p-8">
        {children}
        <div className="flex flex-col gap-4 lg:hidden">
          <InstallButton />
          {!IS_DEMO && <p className="m-0 text-center text-sm leading-relaxed text-muted">{t('auth.heroText')}</p>}
          <SiteLinks pages={[...ABOUT]} className={ABOUT_STYLE} />
        </div>
      </div>
    </main>
  )
}
