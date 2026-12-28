import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { answering, type GameDetailVM } from '@/data/games'
import { resultStep, type MatchResultVM, type ScorerVM } from '@/data/matches'
import { useMatchAction } from '@/data/queries'
import { shortDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

const button = 'flex min-h-11 items-center justify-center rounded-[10px] px-3 py-2 text-center text-sm disabled:opacity-50'
const primary = `${button} bg-accent font-bold text-bg hover:bg-accent-hover`
const plain = `${button} border border-line bg-surface font-semibold hover:border-muted`

/** On a match's page, once it has started: the score, who scored, and what's left for the captain or the admin to do. */
export function ResultPanel({ detail: { game, team, role }, paused }: { detail: GameDetailVM; paused: boolean }) {
  const { t } = useTranslation()
  const { match } = game
  const state = answering(game)
  if (!match || (state !== 'started' && state !== 'over')) return null
  const { score: result } = match
  const opponent = match.opponent ?? t('match.otherTeam')
  const canWrite = role.isStaff && !paused
  if (!result && !canWrite && state === 'started') return null

  return (
    <Panel aria-labelledby="resultado" className={canWrite && resultStep(result) ? 'border-accent!' : ''}>
      <div className="flex items-center justify-between gap-3">
        <SectionLabel id="resultado">{t('result.title')}</SectionLabel>
        {result && <Standing state={result.state} />}
      </div>
      {result ? (
        <>
          <Score result={result} team={team.name} opponent={opponent} />
          <Explained result={result} opponent={opponent} isStaff={role.isStaff} />
          {canWrite && <Actions gameId={game.id} result={result} />}
        </>
      ) : canWrite ? (
        <>
          <p className="m-0 text-sm text-soft">{t(state === 'over' ? 'result.ask' : 'result.askEarly')}</p>
          <Link to="/jogo/$eventId/resultado" params={{ eventId: game.id }} className={primary}>
            {t('result.close')}
          </Link>
        </>
      ) : (
        <p className="m-0 text-[13px] leading-snug text-muted">{t('result.notYet')}</p>
      )}
    </Panel>
  )
}

export function Standing({ state }: { state: MatchResultVM['state'] }) {
  const { t } = useTranslation()
  const final = state === 'final'
  return <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${final ? 'border-line text-soft' : 'border-warn-line bg-warn-bg text-warn-ink'}`}>{t(final ? 'result.final' : 'result.pending')}</span>
}

function Score({ result, team, opponent }: { result: MatchResultVM; team: string; opponent: string }) {
  const { t } = useTranslation()
  const side = (name: string, scorers: ScorerVM[]) => (
    <div className="flex min-w-0 flex-col gap-1 text-center">
      <span className="break-words text-sm font-bold leading-tight">{name}</span>
      {scorers.map((s, i) => (
        <span key={i} className="break-words text-xs leading-snug text-soft">
          {s.goals > 1 ? t('result.scorerMany', { name: s.name, goals: s.goals }) : s.name}
        </span>
      ))}
    </div>
  )
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3">
      {side(team, (result.lineup ?? []).filter((p) => p.goals > 0))}
      <span className="-mt-1.5 whitespace-nowrap font-display text-[44px] font-bold leading-none">
        {result.us}–{result.them}
      </span>
      {side(opponent, result.theirScorers)}
    </div>
  )
}

/** Why it doesn't count yet, in one line. Nothing once it does. */
function Explained({ result, opponent, isStaff }: { result: MatchResultVM; opponent: string; isStaff: boolean }) {
  const { t } = useTranslation()
  const { state, mine, theirs, countsAt } = result
  if (state === 'final') return null
  const when = countsAt && `${shortDate(countsAt).toLowerCase()}, ${time(countsAt)}`
  return (
    <p className="m-0 text-[13px] leading-snug text-soft">
      {state === 'disputed' ? t('result.disputed', { opponent, ...theirs }) : t(mine ? 'result.waitingThem' : isStaff ? 'result.waitingUs' : 'result.waitingUsMember', { opponent, when })}
    </p>
  )
}

/** Captain and admin: agree in one tap, or open the form. */
function Actions({ gameId, result }: { gameId: string; result: MatchResultVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const { us, them } = result.theirs ?? result
  const confirm = useMatchAction((api) => api.confirmResult(gameId, us, them))
  const step = resultStep(result)
  const form = (label: string, className = plain) => (
    <Link to="/jogo/$eventId/resultado" params={{ eventId: gameId }} className={className}>
      {label}
    </Link>
  )
  if (!step) {
    if (!result.lineup) return form(t('result.lineup'), primary)
    return form(t(result.closed ? 'result.changeLineup' : result.state === 'final' ? 'result.correct' : 'result.change'))
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={!online || confirm.isPending} onClick={() => confirm.mutate([])} className={primary}>
          {step === 'confirm' ? t('result.confirm') : t('result.accept', { us, them })}
        </button>
        {form(t(step === 'confirm' ? 'result.notSo' : 'result.changeOurs'))}
      </div>
      {result.theirScorers.length > 0 && <p className="m-0 text-xs leading-snug text-muted">{t('result.theirScorersNote')}</p>}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={confirm.error} />
    </>
  )
}
