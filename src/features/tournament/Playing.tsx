import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { Panel, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { PrimaryButton, quietLinkClass } from '@/components/ui'
import { runMatch } from '@/data/liveTournaments'
import { matchClock, matchStep, type MatchStep, type MatchTimes, type MyTournamentVM, type TournamentMatchVM, type TournamentVM } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { dateValue } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { clockText, minuteText, shapeText } from './text'

/** From the tournament's first day, whatever the time each match is scheduled for. */
export const canStart = ({ state, startsOn }: Pick<TournamentVM, 'state' | 'startsOn'>) => state === 'live' && dateValue(new Date()) >= startsOn

/** The minute of a match being played, for the lists. */
export function Minute({ tournament, match }: { tournament: MatchTimes; match: TournamentMatchVM }) {
  const { t } = useTranslation()
  return minuteText(t, matchClock(match, tournament, useNow()))
}

/** For whoever is refereeing: starts the match, takes it to the break and to the second part, and shows the time. Nothing moves by itself. Its result is what ends it. */
export function PlayPanel({ tournament, match }: { tournament: MyTournamentVM; match: TournamentMatchVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const step = matchStep(match) as Exclude<MatchStep, 'over'>
  const run = useTournamentAction((to: MatchStep) => runMatch(match.id, match.version, step, to))
  const next = ({ waiting: 'first', first: tournament.parts === 2 ? 'break' : null, break: 'second', second: null } as const)[step]
  const button = { first: 'tournament.play.start', break: 'tournament.play.toBreak', second: 'tournament.play.toSecond' } as const
  const before = { waiting: null, first: 'waiting', break: 'first', second: 'break' } as const
  const shape = shapeText(t, tournament)

  async function undo() {
    if (step !== 'waiting' && (await ask(t(`tournament.play.undoConfirm.${step}`), t(`tournament.play.undo.${step}`), { danger: step === 'first' }))) run.mutate(before[step]!)
  }

  if (step === 'waiting' && !canStart(tournament)) return tournament.state === 'live' ? <p className="m-0 text-sm text-muted">{t('tournament.play.notYet', { day: planDay(tournament.startsOn) })}</p> : null
  return (
    <Panel aria-labelledby="a-jogar" className={step === 'waiting' ? '' : 'border-accent!'}>
      {step === 'waiting' ? (
        <div>
          <SectionTitle id="a-jogar">{shape}</SectionTitle>
          <p className="m-0 mt-1 text-sm text-muted">{t('tournament.play.startText')}</p>
        </div>
      ) : (
        <Clock tournament={tournament} match={match} shape={shape} />
      )}
      <ErrorNotice error={run.error} />
      {next && (
        <PrimaryButton type="button" disabled={run.isPending || !online} onClick={() => run.mutate(next)}>
          {t(button[next])}
        </PrimaryButton>
      )}
      {step !== 'waiting' && (
        <button type="button" disabled={run.isPending || !online} onClick={() => void undo()} className={`${quietLinkClass} -my-1 self-center`}>
          {t(`tournament.play.undo.${step}`)}
        </button>
      )}
    </Panel>
  )
}

function Clock({ tournament, match, shape }: { tournament: MyTournamentVM; match: TournamentMatchVM; shape: string }) {
  const { t } = useTranslation()
  const { step, seconds, late } = matchClock(match, tournament, useNow())
  const part = step as 'first' | 'break' | 'second'
  return (
    <div className="text-center">
      <SectionTitle id="a-jogar" className="text-accent">
        {tournament.parts === 2 ? `${t('tournament.play.now')} · ${t(`tournament.play.step.${part}`)}` : t('tournament.play.now')}
      </SectionTitle>
      <div role="timer" className={`mt-1 font-display text-2xl font-bold tabular-nums ${late === null ? '' : 'text-warn'}`}>
        {clockText(seconds)}
      </div>
      <p className={`m-0 mt-1 text-sm ${late === null ? 'text-muted' : 'text-warn-ink'}`}>
        {late === null ? shape : t(`tournament.play.late.${tournament.parts === 2 ? part : 'whole'}`, { late: clockText(late) })}
      </p>
    </div>
  )
}
