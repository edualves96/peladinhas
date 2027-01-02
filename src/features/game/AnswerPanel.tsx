import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { RsvpButtons, SlotsBar } from '@/components/bits'
import { answering, isOpen, myStatus, tally, type GameVM } from '@/data/games'
import { useRsvp } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { relativeDay, time } from '@/lib/format'

/** "6 de 10 confirmados", and how many are missing. */
export function Confirmed({ going, min, missing = 0 }: { going: number; min: number; missing?: number }) {
  const { t } = useTranslation()
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-bold">{going}</span>
        <span className="min-w-0 flex-1 text-base text-muted">{t(going > min ? 'teamHome.confirmedOver' : 'teamHome.confirmedOf', { min })}</span>
        {missing > 0 && <span className="text-sm font-semibold text-warn">{t('teamHome.missing', { count: missing })}</span>}
      </div>
      <SlotsBar filled={going} total={min} className="mt-2" />
    </div>
  )
}

/** How many are going, my answer, and until when. The same on Início, which adds the other answers, and on the game's page. `paused`: the team's plan ended before this game. */
export function AnswerPanel({ game, breakdown = false, paused = false }: { game: GameVM; breakdown?: boolean; paused?: boolean }) {
  const { t } = useTranslation()
  const { answer, waiting, refusal } = useRsvp(game.id)
  const n = tally(game)
  const state = answering(game)
  const open = isOpen(game)
  const others = breakdown && [n.maybe > 0 && t('teamHome.maybes', { count: n.maybe }), n.notGoing > 0 && t('teamHome.noes', { count: n.notGoing }), n.noAnswer > 0 && t('teamHome.silent', { count: n.noAnswer })]
  const until = state === 'open' && (game.deadline === game.startsAt ? t('game.respondAnytime') : t('game.respondBy', { when: relativeDay(game.deadline), time: time(game.deadline) }))
  const line = [...(others || []), until].filter(Boolean).join(' · ')
  return (
    <>
      <Confirmed going={n.going} min={game.minPlayers} missing={open ? n.missing : 0} />
      <RsvpButtons value={myStatus(game)} onChange={answer} disabled={paused || !open} />
      {line && <p className="m-0 text-sm text-muted first-letter:uppercase">{line}</p>}
      <div role="status" className="contents">
        {paused && open && <p className="m-0 text-sm text-warn-ink">{t('plan.gamePaused')}</p>}
        {waiting && <p className="m-0 text-sm font-semibold text-warn-ink">{t('game.waiting')}</p>}
        {state === 'late' && !waiting && !paused && <p className="m-0 text-sm text-warn-ink">{t('game.lateNote')}</p>}
        {state === 'started' && <p className="m-0 text-sm text-muted">{t('game.started')}</p>}
        {state === 'over' && <p className="m-0 text-sm text-muted">{t('game.past')}</p>}
      </div>
      {refusal && !paused && <ErrorNotice error={new RefusedError(refusal)} />}
    </>
  )
}
