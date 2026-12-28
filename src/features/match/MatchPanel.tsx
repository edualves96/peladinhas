import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconSearch } from '@/components/icons'
import { isOpen, type GameDetailVM, type GameVM } from '@/data/games'
import { placesToAsk, type MatchChangeVM, type MatchVM } from '@/data/matches'
import { useMatchAction, useMatchContacts } from '@/data/queries'
import { longDate, time } from '@/lib/format'
import { isMobile, showPhone, whatsappUrl } from '@/lib/phone'
import { useOnline } from '@/lib/useOnline'
import { AskedTeams } from './AskedTeams'
import { ChallengeLink } from './ChallengeLink'

/** On a match's page: how to get an opponent while nobody has accepted, then who the other team is and any change being asked. */
export function MatchPanel({ detail, paused }: { detail: GameDetailVM; paused: boolean }) {
  const { t } = useTranslation()
  const { game, team, role } = detail
  const { match } = game
  if (!match || game.cancelled) return null
  const { opponent, change } = match

  if (!match.linked) {
    if (!isOpen(game)) return null
    if (!role.isStaff || !match.code) return <p className="m-0 text-[13px] text-muted">{t(opponent ? 'match.waitingMember' : 'match.searchMember')}</p>
    return <Waiting detail={detail} match={match} code={match.code} paused={paused} />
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
        {role.isStaff && <Contacts gameId={game.id} teamId={team.id} />}
      </Panel>
    </>
  )
}

/** What to say while nobody has accepted: a team was named, some were asked, all of them said no, or nobody was asked yet. */
function waitingText({ opponent, declined, invitedId, asked = [] }: MatchVM) {
  if (opponent && declined) return { title: 'match.declinedTitle', text: 'match.declinedText', stuck: true } as const
  if (opponent) return { title: 'match.waiting', text: invitedId ? 'match.invitedText' : 'match.waitingText', stuck: false } as const
  if (asked.some((a) => a.status === 'pending')) return { title: 'match.waiting', text: 'match.askedText', stuck: false } as const
  if (asked.length > 0) return { title: 'match.nobodyTitle', text: 'match.nobodyText', stuck: true } as const
  return { title: 'match.searchTitle', text: 'match.searchText', stuck: true } as const
}

function Waiting({ detail: { game, team }, match, code, paused }: { detail: GameDetailVM; match: MatchVM; code: string; paused: boolean }) {
  const { t } = useTranslation()
  const { title, text, stuck } = waitingText(match)
  // With a name written, that's who it's against, unless they said no.
  const canFind = !paused && (stuck || (!match.opponent && placesToAsk(match) > 0))
  return (
    <Panel aria-labelledby="desafio">
      <SectionLabel id="desafio" className={stuck ? 'text-warn' : ''}>
        {t(title)}
      </SectionLabel>
      <p className="m-0 text-sm leading-snug text-soft">{t(text, { opponent: match.opponent })}</p>
      {match.asked && <AskedTeams gameId={game.id} teams={match.asked} />}
      {canFind && (
        <Link
          to="/jogo/$eventId/adversario"
          params={{ eventId: game.id }}
          className={`flex h-12 items-center justify-center gap-2 rounded-[10px] text-[15px] ${stuck ? 'bg-accent font-bold text-bg hover:bg-accent-hover' : 'border border-line bg-surface font-semibold hover:border-muted'}`}
        >
          <IconSearch size={19} />
          {t(stuck ? 'match.find' : 'match.findMore')}
        </Link>
      )}
      <ChallengeLink code={code} team={team.name} startsAt={game.startsAt} venue={game.venue.name} plain={canFind} />
    </Panel>
  )
}

/** The other team's numbers, for the captain and the admin, until the day after the match. */
function Contacts({ gameId, teamId }: { gameId: string; teamId: string }) {
  const { t } = useTranslation()
  const contacts = useMatchContacts(gameId, true).data ?? []
  const action = 'flex h-11 min-w-0 items-center justify-center rounded-[10px] border border-line bg-surface-2 px-2 text-sm font-semibold hover:border-muted'
  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-line pt-2.5">
      {contacts.length > 0 && (
        <>
          <ul aria-label={t('match.contacts')} className="m-0 flex list-none flex-col gap-2 p-0">
            {contacts.map((c) => (
              <li key={`${c.name} ${c.phone}`} className="flex flex-col gap-1.5">
                <span className="break-words text-sm font-semibold">{c.name}</span>
                <div className="grid auto-cols-fr grid-flow-col gap-2">
                  <a href={`tel:${c.phone}`} aria-label={t('match.call', { name: c.name })} className={action}>
                    {showPhone(c.phone)}
                  </a>
                  {isMobile(c.phone) && (
                    <a href={whatsappUrl(c.phone)} target="_blank" rel="noreferrer" aria-label={t('match.whatsappTo', { name: c.name })} className={action}>
                      {t('match.whatsapp')}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs leading-snug text-muted">{t('match.contactsNote')}</p>
        </>
      )}
      <Link to="/desafios/$teamId" params={{ teamId }} className="self-start py-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
        {t('match.myPhone')}
      </Link>
    </div>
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
