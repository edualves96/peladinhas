import { Link, useNavigate } from '@tanstack/react-router'
import { Fragment, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Notice, SectionLabel, TabScreen } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPlus } from '@/components/icons'
import { claimTournamentTeam } from '@/data/liveTournaments'
import type { TournamentSummary } from '@/data/tournaments'
import { ExternalList } from './ExternalList'
import { useMyTournaments, useTournamentAction } from './hooks'
import { MyEntries } from './MyEntries'
import { TournamentLink } from './MyTournaments'
import { TournamentList } from './TournamentList'

const TABS = ['todos', 'meus', 'externos'] as const
export type TournamentsTab = (typeof TABS)[number]

/**
 * Torneios, one of the main screens: everyone's, mine, and the ones played outside 5aside. Which one is on screen is in the address, so that coming back
 * from a tournament finds the same one. With `invite`, someone accepted it without an account and has just logged in: now it's kept here.
 */
export function TournamentsPage({ invite, tab }: { invite?: string; tab?: TournamentsTab }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const query = useMyTournaments()
  const claim = useTournamentAction(claimTournamentTeam)
  const claimed = useRef(false)
  const { mutate } = claim
  useEffect(() => {
    if (!invite || claimed.current) return
    claimed.current = true
    mutate(invite, { onSuccess: () => void navigate({ to: '/torneios', search: { ver: 'meus' }, replace: true }) })
  }, [invite, mutate, navigate])

  const mine = query.data
  // Until someone chooses: their own, if they have any. Without knowing, everyone's.
  const shown = tab ?? (invite || mine?.length ? 'meus' : mine || query.isError ? 'todos' : null)
  return (
    <TabScreen
      header={
        <header className="flex flex-col gap-3 px-4 pb-2.5 pt-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="m-0 font-display text-[28px] font-bold leading-none lg:text-[32px]">{t('tournament.title')}</h1>
            <Link to="/torneios/novo" className="flex h-11 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-bold text-bg hover:bg-accent-hover">
              <IconPlus size={18} />
              {t('tournament.create')}
            </Link>
          </div>
          <nav aria-label={t('tournament.list.tabs')} className="grid grid-cols-[auto_auto_auto] gap-1.5 lg:max-w-md">
            {TABS.map((ver) => (
              <Link
                key={ver}
                to="/torneios"
                search={{ ver }}
                replace
                aria-current={ver === shown ? 'page' : undefined}
                className={`flex h-11 items-center justify-center whitespace-nowrap rounded-[10px] border px-2 text-sm font-semibold ${ver === shown ? 'border-accent text-accent' : 'border-line text-soft hover:border-muted hover:text-ink'}`}
              >
                {t(`tournament.list.${ver}`)}
              </Link>
            ))}
          </nav>
        </header>
      }
    >
      {claim.isSuccess && <Notice>{t('tournament.claimed')}</Notice>}
      <ErrorNotice error={claim.error} />
      {shown === 'externos' ? <ExternalList /> : shown === 'todos' ? <TournamentList /> : shown && mine ? <Mine list={mine} /> : <LoadingScreen query={query} />}
    </TabScreen>
  )
}

/** The ones I organise, help with, or have a team in. */
function Mine({ list: all }: { list: TournamentSummary[] }) {
  const { t } = useTranslation()
  if (all.length === 0) return <p className="m-0 text-sm leading-relaxed text-soft">{t('tournament.intro')}</p>
  const lists = [
    { label: t('tournament.mine'), list: all.filter((x) => x.mine) },
    { label: t('tournament.helping'), list: all.filter((x) => !x.mine && x.helper) },
    { label: t('tournament.playing'), list: all.filter((x) => !x.mine && !x.helper) },
  ]
  return lists.map(
    ({ label, list }) =>
      list.length > 0 && (
        <section key={label} className="flex flex-col gap-2">
          <SectionLabel className="mt-1">{label}</SectionLabel>
          {list.map((x) => (
            <Fragment key={x.id}>
              <TournamentLink tournament={x} />
              <MyEntries tournament={x} />
            </Fragment>
          ))}
        </section>
      ),
  )
}
