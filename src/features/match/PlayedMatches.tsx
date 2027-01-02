import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowDay, RowText, Section, Todo } from '@/components/bits'
import { textLinkClass } from '@/components/ui'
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
    <Link to="/jogo/$eventId" params={{ eventId: match.gameId }} className={rowClass}>
      <RowDay top={monthShort(match.startsAt).toLowerCase()} day={dayOfMonth(match.startsAt)} />
      <RowText title={against(t, match.opponent, true)}>
        {[match.tournament, result?.noShow && t(result.noShow === 'us' ? 'tournament.day.weNoShow' : 'tournament.noShow')].filter(Boolean).join(' · ')}
        {result?.state !== 'final' && <span className="block">{step ? <Todo>{t(STEPS[step])}</Todo> : t(result ? 'result.pending' : 'result.none')}</span>}
      </RowText>
      {result && (
        <span className={`shrink-0 whitespace-nowrap font-display text-lg font-bold ${result.state === 'final' ? '' : 'text-muted'}`}>
          {result.us}–{result.them}
          {typeof result.usPens === 'number' && <span className="block text-right font-sans text-xs font-normal text-muted">{t('tournament.day.pens', { us: result.usPens, them: result.themPens })}</span>}
        </span>
      )}
      <RowArrow />
    </Link>
  )
}

function Matches({ matches, isStaff }: { matches: PlayedMatchVM[]; isStaff: boolean }) {
  return (
    <List>
      {matches.map((m) => (
        <PlayedMatch key={m.id ?? m.gameId} match={m} isStaff={isStaff} />
      ))}
    </List>
  )
}

interface Props {
  teamId: string
  isStaff: boolean
}

/** At the top of Início: matches that wait for the captain or the admin. */
export function MatchesToClose({ teamId, isStaff }: Props) {
  const { t } = useTranslation()
  const matches = recentMatches(useTeamResults(teamId).data?.matches ?? [], isStaff).filter((m) => isStaff && resultStep(m.result))
  return matches.length > 0 && <Section title={t('result.toClose')}><Matches matches={matches} isStaff={isStaff} /></Section>
}

/** At the end of Início: the latest score, for a few days. Nothing while it still waits above. */
export function LatestScore({ teamId, isStaff }: Props) {
  const { t } = useTranslation()
  const matches = recentMatches(useTeamResults(teamId).data?.matches ?? [], isStaff).filter((m) => !isStaff || !resultStep(m.result))
  return matches.length > 0 && <Section title={t('result.latest')}><Matches matches={matches} isStaff={isStaff} /></Section>
}

/** On Equipa: the record and the last three matches. Nothing for a team that never played another. */
export function TeamResults({ teamId, isStaff }: Props) {
  const { t } = useTranslation()
  const { data } = useTeamResults(teamId)
  if (!data || data.matches.length === 0) return null
  return (
    <Section
      title={t('result.section')}
      action={
        <Link to="/equipa/resultados" className={textLinkClass}>
          {t('result.all')}
        </Link>
      }
    >
      <p className="m-0 -mt-1 text-sm text-muted">{t('result.record', data.record)}</p>
      <Matches matches={data.matches.slice(0, 3)} isStaff={isStaff} />
    </Section>
  )
}
