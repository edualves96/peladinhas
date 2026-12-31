import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { LogEntry, ManagerRole } from '@/data/managers'
import { planText } from '@/features/plan/text'
import { euros, relativeDay, time } from '@/lib/format'
import { useLog } from './hooks'
import { Shell } from './Shell'

export function LogPage({ role }: { role: ManagerRole }) {
  const log = useLog()
  return (
    <Shell page="log" role={role} query={log}>
      <LogList entries={log.data ?? []} withTeam />
    </Shell>
  )
}

function logText(t: TFunction, entry: LogEntry): string {
  const what = entry.places ? t('gestor.upTo', { count: entry.places }) : planText(t, { months: entry.months ?? 0, packs: entry.packs ?? 0 })
  const text = t(`gestor.logText.${entry.action}`, { what, amount: euros(entry.cents ?? 0), person: entry.person })
  if ((entry.action === 'refunded' || entry.action === 'tournament_refunded') && !entry.cents) return t('gestor.logUndone')
  if (['activated', 'tournament_activated', 'tournament_more'].includes(entry.action)) return `${text} · ${entry.cents ? euros(entry.cents) : t('plan.offer')}`
  return entry.action === 'freed' && entry.packs ? `${text}, ${what}` : text
}

/** Who did what, the latest first. */
export function LogList({ entries, withTeam = false }: { entries: LogEntry[]; withTeam?: boolean }) {
  const { t } = useTranslation()
  if (entries.length === 0) return <p className="m-0 py-2 text-sm text-muted">{t('gestor.logEmpty')}</p>
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {entries.map((entry) => (
        <li key={entry.id} className="border-t border-line py-2.5 first:border-t-0">
          <div className="text-sm font-semibold">
            {withTeam && entry.team && (
              <>
                {entry.teamId ? (
                  <Link to="/gestor/equipas/$teamId" params={{ teamId: entry.teamId }} className="text-accent hover:text-accent-hover">
                    {entry.team}
                  </Link>
                ) : (
                  entry.team
                )}
                {' · '}
              </>
            )}
            {withTeam && entry.tournament && (
              <>
                {entry.tournamentId ? (
                  <Link to="/gestor/torneios/$id" params={{ id: entry.tournamentId }} className="text-accent hover:text-accent-hover">
                    {entry.tournament}
                  </Link>
                ) : (
                  entry.tournament
                )}
                {' · '}
              </>
            )}
            {logText(t, entry)}
          </div>
          {entry.note && <div className="mt-0.5 break-words text-[13px] text-soft">“{entry.note}”</div>}
          <div className="mt-0.5 text-xs text-muted">
            {entry.manager} · {relativeDay(entry.at)}, {time(entry.at)}
          </div>
        </li>
      ))}
    </ul>
  )
}
