import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AppFrame, BackIcon, backLinkClass, LoadingScreen, Notice } from '@/components/bits'
import type { ManagerRole, Stats } from '@/data/managers'
import { planDay } from '@/features/plan/text'

const TABS = [
  { to: '/gestor', name: 'home' },
  { to: '/gestor/equipas', name: 'teams' },
  { to: '/gestor/torneios', name: 'tournaments' },
  { to: '/gestor/coach', name: 'coach' },
  { to: '/gestor/registo', name: 'log' },
  { to: '/gestor/gestores', name: 'people' },
] as const

/** Around the dashboard's main screens: a title, and the way between them. Wider than the rest of the app on a computer. */
export function Shell({ page, role, query, children }: { page: (typeof TABS)[number]['name']; role: ManagerRole; query?: Parameters<typeof LoadingScreen>[0]['query'] & { data: unknown }; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <AppFrame>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col sm:max-w-3xl lg:max-w-5xl lg:pt-4">
        <header className="flex items-center gap-1 px-1.5 pt-2 lg:px-4">
          <Link to="/perfil" aria-label={t('common.back')} className={`${backLinkClass} lg:hidden`}>
            <BackIcon />
          </Link>
          <h1 className="m-0 font-display text-[28px] font-bold leading-none">{t('gestor.title')}</h1>
        </header>
        <nav aria-label={t('gestor.nav.label')} className="flex flex-wrap gap-x-1 px-4 py-2">
          {TABS.filter((tab) => tab.name !== 'people' || role === 'owner').map((tab) => (
            <Link
              key={tab.name}
              to={tab.to}
              aria-current={tab.name === page ? 'page' : undefined}
              className={`inline-flex h-11 shrink-0 items-center rounded-[10px] px-3 text-sm font-semibold ${tab.name === page ? 'bg-surface-2 text-accent' : 'text-soft hover:bg-surface hover:text-ink'}`}
            >
              {t(`gestor.nav.${tab.name}`)}
            </Link>
          ))}
        </nav>
        {query && !query.data ? <LoadingScreen query={query} /> : <main className="flex flex-1 flex-col gap-4 px-4 pb-6 pt-1">{children}</main>}
      </div>
    </AppFrame>
  )
}

/** Until the launch, or activating a team would look like it did nothing. */
export function OffNotice({ launchDay }: { launchDay: Stats['launchDay'] }) {
  const { t } = useTranslation()
  return (
    <Notice tone="warn">
      <strong>{t('gestor.offTitle')}.</strong> {launchDay && `${t('gestor.launchOn', { day: planDay(launchDay) })} `}
      {t('gestor.offText')}
    </Notice>
  )
}
