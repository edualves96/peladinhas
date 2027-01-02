import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionTitle } from '@/components/bits'
import { smallClass } from '@/components/ui'
import type { TournamentDayMatchVM, TournamentDayVM } from '@/data/tournamentDays'
import { time } from '@/lib/format'
import { entryText, opponentText, roundText } from './text'

/** On a game that is a day of a tournament: our matches that day, with the results the organiser writes. */
export function DayPanel({ day }: { day: TournamentDayVM }) {
  const { t } = useTranslation()
  const { matches, code, team, entry, format } = day
  const paid = entry && (entry.paid ? 'paid' : entry.cents ? 'unpaid' : null)
  if (matches.length === 0 && !code && !paid) return null
  // Without matches, the day was cancelled or the games left this team: only the way to the tournament is left.
  return (
    <Panel aria-labelledby="torneio">
      <SectionTitle id="torneio">{matches.length > 0 ? t('tournament.day.title', { count: matches.length }) : t('tournament.one')}</SectionTitle>
      {matches.length > 0 && (
        <ul className="m-0 -my-1 flex list-none flex-col divide-y divide-line p-0">
          {matches.map((m) => (
            <DayMatch key={m.id} match={m} format={format ?? 'league'} />
          ))}
        </ul>
      )}
      {team && matches.length > 0 && <p className="m-0 break-words text-sm text-muted">{t('tournament.day.as', { team })}</p>}
      {paid && <EntryLine cents={entry!.cents} paid={entry!.paid} />}
      {code && (
        <Link to="/torneio/$code" params={{ code }} className={smallClass}>
          {t('tournament.day.page')}
        </Link>
      )}
    </Panel>
  )
}

/** For whoever runs the team: what it pays the organiser, and whether they say it's paid. Nothing when they said nothing. */
export function EntryLine({ cents, paid }: { cents: number | null; paid: boolean }) {
  const { t } = useTranslation()
  if (!cents && !paid) return null
  return <p className={`m-0 text-sm font-semibold ${paid ? 'text-accent' : 'text-warn'}`}>{entryText(t, cents, paid)}</p>
}

function DayMatch({ match, format }: { match: TournamentDayMatchVM; format: NonNullable<TournamentDayVM['format']> }) {
  const { t } = useTranslation()
  const { startsAt, pitch, opponent, us, them, usPens, themPens, noShow, playing } = match
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="w-14 shrink-0">
        <span className="block font-display text-lg font-bold leading-none tabular-nums">{time(startsAt)}</span>
        <span className="mt-1 block text-sm text-muted">{t('tournament.pitch', { number: pitch })}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block break-words text-base leading-snug ${opponent ? 'font-semibold' : 'text-muted'}`}>{opponentText(t, match)}</span>
        <span className="mt-0.5 block text-sm text-muted">{[roundText(t, match, format), noShow && t(noShow === 'us' ? 'tournament.day.weNoShow' : 'tournament.noShow')].filter(Boolean).join(' · ')}</span>
      </span>
      {us === null && playing && <span className="shrink-0 text-sm font-semibold text-accent">{t('tournament.play.now')}</span>}
      {us !== null && (
        <span className="shrink-0 whitespace-nowrap font-display text-lg font-bold leading-none tabular-nums">
          {us}–{them}
          {usPens !== null && <span className="mt-1 block text-right text-sm font-normal text-muted">{t('tournament.day.pens', { us: usPens, them: themPens })}</span>}
        </span>
      )}
    </li>
  )
}
