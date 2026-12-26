import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { RsvpButtons, SlotsBar } from '@/components/bits'
import { answering, isOpen, myStatus, tally, type GameVM } from '@/data/games'
import { useRsvp } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { relativeDay, time } from '@/lib/format'

/** How many are going, my answer, and what's up with it. The same on Início and on the game's page. `paused`: the team's plan ended before this game. */
export function AnswerPanel({ game, countLabel, breakdown = false, paused = false }: { game: GameVM; countLabel: string; breakdown?: boolean; paused?: boolean }) {
  const { t } = useTranslation()
  const { answer, waiting, refusal } = useRsvp(game.id)
  const n = tally(game)
  const state = answering(game)
  return (
    <>
      <div>
        <div className="flex items-baseline justify-between">
          <div>
            <span className="font-display text-[42px] font-bold leading-none">{n.going}</span>
            <span className="text-[15px] text-muted"> {countLabel}</span>
          </div>
          {n.missing > 0 && isOpen(game) && <span className="text-[13px] font-bold text-warn">{t('teamHome.missing', { count: n.missing })}</span>}
        </div>
        <SlotsBar filled={n.going} total={game.minPlayers} className="mt-2" />
        {breakdown && <div className="mt-2 text-xs text-muted">{t('teamHome.breakdown', { maybe: n.maybe, no: n.notGoing, pending: n.noAnswer })}</div>}
      </div>
      <RsvpButtons value={myStatus(game)} onChange={answer} disabled={paused || !isOpen(game)} />
      <div role="status" className="contents">
        {paused && isOpen(game) && <p className="m-0 text-[13px] leading-snug text-warn-ink">{t('plan.gamePaused')}</p>}
        {waiting && <p className="m-0 text-[13px] font-semibold text-warn-ink">{t('game.waiting')}</p>}
        {state === 'late' && !waiting && !paused && <p className="m-0 text-xs leading-snug text-muted">{t('game.lateNote')}</p>}
        {state === 'started' && <p className="m-0 text-xs text-muted">{t('game.started')}</p>}
        {state === 'over' && <p className="m-0 text-xs text-muted">{t('game.past')}</p>}
      </div>
      {refusal && !paused && <ErrorNotice error={new RefusedError(refusal)} />}
    </>
  )
}

/** "Até amanhã, 21:00" */
export function DeadlineLabel({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const state = answering(game)
  if (state === 'cancelled') return <span className="text-xs font-bold text-danger">{t('game.cancelled')}</span>
  if (!isOpen(game)) return null
  return (
    <span className="text-xs font-semibold text-warn">
      {state === 'late'
        ? t('game.deadlineClosed')
        : game.deadline === game.startsAt
          ? t('game.deadlineStart')
          : t('game.deadline', { when: relativeDay(game.deadline), time: time(game.deadline) })}
    </span>
  )
}
