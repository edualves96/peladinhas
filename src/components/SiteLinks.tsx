import { useTranslation } from 'react-i18next'
import type { PUBLIC_PAGES } from '@/lib/addresses'
import { IS_DEMO } from '@/lib/demoMode'

const LABELS = {
  '/futebol-5': 'auth.aboutApp',
  '/organizar-torneio-futebol-5': 'auth.aboutTournaments',
  '/sorteio-de-equipas': 'auth.aboutDraw',
  '/precos': 'nav.prices',
  '/patrocinios': 'auth.sponsors',
  '/contacto': 'auth.contact',
  '/privacidade': 'auth.privacy',
} as const satisfies Record<(typeof PUBLIC_PAGES)[number], string>

/** Links to the pages that aren't the app (site/). Plain ones, because the router doesn't know them. The demo has none. */
export function SiteLinks({ pages, className = '' }: { pages: (keyof typeof LABELS)[]; className?: string }) {
  const { t } = useTranslation()
  if (IS_DEMO) return null
  return (
    <nav aria-label={t('auth.about')} className={`flex flex-wrap justify-center gap-x-6 ${className}`}>
      {pages.map((page) => (
        <a key={page} href={page} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
          {t(LABELS[page])}
        </a>
      ))}
    </nav>
  )
}
