import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Notice, SectionLabel, TabScreen } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPlus } from '@/components/icons'
import { claimTournamentTeam } from '@/data/liveTournaments'
import { useMyTeams } from '@/data/queries'
import { useMyTournaments, useTournamentAction } from './hooks'
import { TournamentLink } from './MyTournaments'

/** Torneios, one of the main screens: every tournament of mine. With `invite`, someone accepted it without an account and has just logged in: now it's kept here. */
export function TournamentsPage({ invite }: { invite?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const query = useMyTournaments()
  const teams = useMyTeams()
  const claim = useTournamentAction(claimTournamentTeam)
  const claimed = useRef(false)
  const { mutate } = claim
  useEffect(() => {
    if (!invite || claimed.current) return
    claimed.current = true
    mutate(invite, { onSuccess: () => void navigate({ to: '/torneios', replace: true }) })
  }, [invite, mutate, navigate])

  if (!query.data) return <LoadingScreen query={query} />
  const lists = [
    { label: t('tournament.mine'), list: query.data.filter((x) => x.mine) },
    { label: t('tournament.helping'), list: query.data.filter((x) => !x.mine && x.helper) },
    { label: t('tournament.playing'), list: query.data.filter((x) => !x.mine && !x.helper) },
  ]
  return (
    <TabScreen
      header={
        <header className="px-4 pb-2.5 pt-4">
          <h1 className="m-0 font-display text-[28px] font-bold leading-none lg:text-[32px]">{t('tournament.title')}</h1>
        </header>
      }
    >
      {claim.isSuccess && (
        <Notice>
          {t('tournament.claimed')}
          {teams.data?.length === 0 && (
            <>
              {' '}
              {t('tournament.claimedNoTeam')}{' '}
              <Link to="/equipa/nova" className="font-bold underline underline-offset-4">
                {t('noTeam.create')}
              </Link>
            </>
          )}
        </Notice>
      )}
      <ErrorNotice error={claim.error} />
      {query.data.length === 0 && <p className="m-0 text-sm leading-relaxed text-soft">{t('tournament.intro')}</p>}
      <Link to="/torneios/novo" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[15px] font-bold text-bg hover:bg-accent-hover lg:self-start lg:px-6">
        <IconPlus size={18} />
        {t('tournament.create')}
      </Link>
      {lists.map(
        ({ label, list }) =>
          list.length > 0 && (
            <section key={label} className="flex flex-col gap-2">
              <SectionLabel className="mt-1">{label}</SectionLabel>
              {list.map((x) => (
                <TournamentLink key={x.id} tournament={x} />
              ))}
            </section>
          ),
      )}
    </TabScreen>
  )
}
