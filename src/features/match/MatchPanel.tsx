import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { isOpen, type GameDetailVM, type GameVM } from '@/data/games'
import type { MatchChangeVM, MatchVM } from '@/data/matches'
import { useMatchAction } from '@/data/queries'
import { longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { ChallengeLink } from './ChallengeLink'

/** On a match's page: the link while nobody has accepted, then who the other team is and any change being asked. */
export function MatchPanel({ detail: { game, team, role } }: { detail: GameDetailVM }) {
  const { t } = useTranslation()
  const { match } = game
  if (!match || game.cancelled) return null
  const { opponent, code, change } = match

  if (!match.linked) {
    if (!isOpen(game)) return null
    if (!role.isStaff || !code) return <p className="m-0 text-[13px] text-muted">{t('match.waitingMember')}</p>
    return (
      <Panel aria-labelledby="desafio">
        <SectionLabel id="desafio" className={match.declined ? 'text-warn' : ''}>
          {t(match.declined ? 'match.declinedTitle' : 'match.waiting')}
        </SectionLabel>
        <p className="m-0 text-sm leading-snug text-soft">{t(match.declined ? 'match.declinedText' : match.invitedId ? 'match.invitedText' : 'match.waitingText', { opponent })}</p>
        <ChallengeLink code={code} team={team.name} startsAt={game.startsAt} venue={game.venue.name} />
      </Panel>
    )
  }

  return (
    <>
      {change && isOpen(game) && <Change game={game} match={match} change={change} />}
      <Panel aria-labelledby="adversario" className="gap-1.5">
        <SectionLabel id="adversario">{t('match.opponentPanel')}</SectionLabel>
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words text-base font-bold">{opponent}</span>
          {match.going !== undefined && <span className="shrink-0 text-[13px] font-semibold text-soft">{t('match.going', { count: match.going })}</span>}
        </div>
        <div className="text-[13px] text-muted">{[match.city, match.captain && t('match.captain', { name: match.captain })].filter(Boolean).join(' · ')}</div>
      </Panel>
    </>
  )
}

/** A new day, time or pitch that both teams have to agree on. Captain and admin only. */
function Change({ game, match: { opponent }, change }: { game: GameVM; match: MatchVM; change: MatchChangeVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const answer = useMatchAction((api, accept: boolean) => api.answerChange(game.id, change.id, accept))
  const withdraw = useMatchAction((api) => api.withdrawChange(game.id))
  const busy = !online || answer.isPending || withdraw.isPending
  const button = 'flex h-11 items-center justify-center rounded-[10px] px-3 text-sm disabled:opacity-50'
  const plain = `${button} border border-line bg-surface font-semibold hover:border-muted`
  const venue = change.venue === null ? game.venue.name : [change.venue, change.address].filter(Boolean).join(' · ')
  return (
    <Panel aria-labelledby="mudanca" className={change.mine ? '' : 'border-accent!'}>
      <h2 id="mudanca" className="m-0 text-base font-bold">
        {t(change.mine ? 'match.changeMine' : 'match.changeTheirs', { opponent })}
      </h2>
      <div className="rounded-[10px] bg-surface-2 px-3 py-2.5">
        <div className="text-xs font-semibold text-muted">{t('match.changeTo')}</div>
        <div className="mt-0.5 text-[15px] font-semibold">
          {longDate(change.startsAt)} · {time(change.startsAt)}–{time(change.endsAt)}
        </div>
        <div className="mt-0.5 break-words text-[13px] text-soft">{venue}</div>
      </div>
      <p className="m-0 text-[13px] leading-snug text-muted">{t(change.mine ? 'match.changeMineText' : 'match.changeTheirsText', { opponent })}</p>
      {change.mine ? (
        <button type="button" disabled={busy} onClick={() => withdraw.mutate([])} className={plain}>
          {t('match.withdraw')}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={() => answer.mutate([true])} className={`${button} bg-accent font-bold text-bg hover:bg-accent-hover`}>
            {t('match.accept')}
          </button>
          <button type="button" disabled={busy} onClick={() => answer.mutate([false])} className={plain}>
            {t('match.refuse')}
          </button>
        </div>
      )}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={answer.error ?? withdraw.error} />
    </Panel>
  )
}
