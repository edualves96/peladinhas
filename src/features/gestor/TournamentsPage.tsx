import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { List, rowClass, RowText, Todo } from '@/components/bits'
import { optionClass, TextInput } from '@/components/ui'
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
      <p className="m-0 text-sm text-muted">
        {t('gestor.external.where')}{' '}
        <Link to="/torneios" search={{ ver: 'externos' }} className="font-semibold text-accent hover:text-accent-hover">
          {t('tournament.list.externos')}
        </Link>
      </p>
      <div className="flex flex-col gap-3">
        <TextInput type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('gestor.tournament.search')} placeholder={t('gestor.tournament.search')} className="lg:max-w-sm" />
        <div role="group" aria-label={t('gestor.filter.label')} className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
              className={`min-h-11 rounded-xl px-3 text-sm ${optionClass(f === filter)}`}
            >
              {t(`gestor.tournament.filter.${f}`)}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="m-0 text-sm text-muted">
        {found.length === 0 ? t('gestor.tournament.none') : t('gestor.tournament.count', { count: found.length })}
      </p>
      {found.length > 0 && (
        <List as="ul">
          {found.map((x) => (
            <li key={x.id}>
              <Link to="/gestor/torneios/$id" params={{ id: x.id }} className={rowClass}>
                <RowText title={x.name}>
                  <span className="block text-soft">{x.request ? <Todo>{t('gestor.asks', { what: t('gestor.upTo', { count: x.request.places }), amount: euros(x.request.cents) })}</Todo> : x.winner ? t('gestor.tournament.winner', { team: x.winner }) : t(`tournament.state.${x.state}`)}</span>
                  {[dayText(x.startsOn), t('tournament.teams', { count: x.teams }), x.organiser].join(' · ')}
                </RowText>
                {x.cents > 0 && <span className="shrink-0 text-base font-semibold">{euros(x.cents)}</span>}
              </Link>
            </li>
          ))}
        </List>
      )}
    </Shell>
  )
}
