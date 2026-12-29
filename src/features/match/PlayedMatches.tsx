import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { recentMatches, resultStep, type PlayedMatchVM } from '@/data/matches'
import { useTeamResults } from '@/data/queries'
import { dayOfMonth, monthShort } from '@/lib/format'
import { against } from './against'

const STEPS = { write: 'result.toWrite', confirm: 'result.toConfirm', settle: 'result.toSettle' } as const

/** One match that was played: against whom, the score, and what the captain or the admin still has to do. */
export function PlayedMatch({ match, isStaff }: { match: PlayedMatchVM; isStaff: boolean }) {
  const { t } = useTranslation()
  const { result } = match
  const step = isStaff ? resultStep(result) : null
  return (
    <Link to="/jogo/$eventId" params={{ eventId: match.gameId }} className={`flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 ${step ? 'border-accent hover:border-accent-hover' : 'border-line hover:border-muted'}`}>
      <div className="w-10 shrink-0 text-center">
        <div className="font-display text-2xl font-bold leading-none">{dayOfMonth(match.startsAt)}</div>
        <div className="mt-0.5 text-[11px] font-semibold text-muted">{monthShort(match.startsAt)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="break-words text-[15px] font-semibold">{against(t, match.opponent, true)}</div>
        {match.tournament && (
          <div className="mt-0.5 break-words text-xs text-muted">
            {[match.tournament, result?.noShow && t(result.noShow === 'us' ? 'tournament.day.weNoShow' : 'tournament.noShow')].filter(Boolean).join(' · ')}
          </div>
        )}
        {result?.state !== 'final' && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {t(result ? 'result.pending' : 'result.none')}
            {step && <span className="rounded-full bg-accent px-2.5 py-1 font-bold text-bg">{t(STEPS[step])}</span>}
          </div>
        )}
      </div>
      {result && (
        <span className={`shrink-0 whitespace-nowrap font-display text-[26px] font-bold leading-none ${result.state === 'final' ? '' : 'text-soft'}`}>
          {result.us}–{result.them}
          {typeof result.usPens === 'number' && <span className="mt-1 block text-right text-xs font-semibold text-muted">{t('tournament.day.pens', { us: result.usPens, them: result.themPens })}</span>}
        </span>
      )}
      <IconChevron className="shrink-0 text-muted" />
    </Link>
  )
}

/** On Início: the latest score, and matches that wait for the captain or the admin. */
export function RecentMatches({ teamId, isStaff }: { teamId: string; isStaff: boolean }) {
  const { t } = useTranslation()
  const matches = recentMatches(useTeamResults(teamId).data?.matches ?? [], isStaff)
  if (matches.length === 0) return null
  return (
    <section aria-labelledby="resultados" className="flex flex-col gap-2">
      <SectionLabel id="resultados" className="mt-1">
        {t('result.section')}
      </SectionLabel>
      {matches.map((m) => (
        <PlayedMatch key={m.id ?? m.gameId} match={m} isStaff={isStaff} />
      ))}
    </section>
  )
}

/** On Equipa: the record and the last three matches. Nothing for a team that never played another. */
export function TeamResults({ teamId, isStaff }: { teamId: string; isStaff: boolean }) {
  const { t } = useTranslation()
  const { data } = useTeamResults(teamId)
  if (!data || data.matches.length === 0) return null
  return (
    <section aria-labelledby="resultados" className="flex flex-col gap-2">
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <SectionLabel id="resultados">{t('result.section')}</SectionLabel>
        <span className="text-[13px] font-semibold text-soft">{t('result.record', data.record)}</span>
      </div>
      {data.matches.slice(0, 3).map((m) => (
        <PlayedMatch key={m.id ?? m.gameId} match={m} isStaff={isStaff} />
      ))}
      <Link to="/equipa/resultados" className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-surface-2 text-sm font-semibold hover:bg-line">
        {t('result.all')}
        <IconChevron />
      </Link>
    </section>
  )
}
