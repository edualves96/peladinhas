import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TextInput } from '@/components/ui'
import { findTournaments, type ManagerRole, type TournamentFilter } from '@/data/managers'
import { dayText } from '@/features/tournament/text'
import { euros } from '@/lib/format'
import { useManagedTournaments } from './hooks'
import { Shell } from './Shell'

const FILTERS: TournamentFilter[] = ['all', 'asking', 'preparing', 'on', 'over']

/** The record: every tournament there ever was, the newest first. */
export function TournamentsPage({ role }: { role: ManagerRole }) {
  const { t } = useTranslation()
  const tournaments = useManagedTournaments()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<TournamentFilter>('all')
  const found = findTournaments(tournaments.data ?? [], search, filter)
  return (
    <Shell page="tournaments" role={role} query={tournaments}>
      <p className="m-0 text-sm leading-relaxed text-soft">
        {t('gestor.external.where')}{' '}
        <Link to="/torneios" search={{ ver: 'externos' }} className="font-semibold text-accent hover:text-accent-hover">
          {t('tournament.list.externos')}
        </Link>
      </p>
      <div className="flex flex-col gap-2">
        <TextInput type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('gestor.tournament.search')} placeholder={t('gestor.tournament.search')} className="lg:max-w-sm" />
        <div role="group" aria-label={t('gestor.filter.label')} className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
              className={`h-11 rounded-[10px] border px-3 text-sm font-semibold ${f === filter ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-ink hover:border-muted'}`}
            >
              {t(`gestor.tournament.filter.${f}`)}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="m-0 text-xs text-muted">
        {found.length === 0 ? t('gestor.tournament.none') : t('gestor.tournament.count', { count: found.length })}
      </p>
      <ul className="m-0 grid list-none gap-2 p-0 lg:grid-cols-2">
        {found.map((x) => (
          <li key={x.id}>
            <Link to="/gestor/torneios/$id" params={{ id: x.id }} className={`flex h-full items-start gap-3 rounded-xl border bg-surface p-3 hover:border-muted ${x.request ? 'border-accent' : 'border-line'}`}>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] font-bold leading-snug">{x.name}</span>
                <span className="mt-0.5 block text-sm">{x.request ? t('gestor.asks', { what: t('gestor.upTo', { count: x.request.places }), amount: euros(x.request.cents) }) : x.winner ? t('gestor.tournament.winner', { team: x.winner }) : t(`tournament.state.${x.state}`)}</span>
                <span className="mt-0.5 block break-words text-xs text-muted">{[dayText(x.startsOn), t('tournament.teams', { count: x.teams }), x.organiser].join(' · ')}</span>
              </span>
              {x.cents > 0 && <span className="shrink-0 text-sm font-semibold">{euros(x.cents)}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  )
}
