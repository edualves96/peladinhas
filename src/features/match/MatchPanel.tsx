import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconSearch } from '@/components/icons'
import { primaryClass, secondaryClass, smallClass, smallPrimaryClass, textLinkClass } from '@/components/ui'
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
    if (!role.isStaff || !match.code) return <p className="m-0 text-base text-muted">{t(opponent ? 'match.waitingMember' : 'match.searchMember')}</p>
    return <Waiting detail={detail} match={match} code={match.code} paused={paused} />
  }

  return (
    <>
      {change && isOpen(game) && <Change game={game} match={match} change={change} />}
      <Panel aria-labelledby="adversario">
        <SectionTitle id="adversario">{t('match.opponentPanel')}</SectionTitle>
        <div>
          <p className="m-0 break-words text-base">{opponent}</p>
          <p className="m-0 mt-0.5 break-words text-sm text-muted">{[match.city, match.captain && t('match.captain', { name: match.captain }), match.going !== undefined && t('match.going', { count: match.going })].filter(Boolean).join(' · ')}</p>
        </div>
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
      <SectionTitle id="desafio" className={stuck ? 'text-warn' : ''}>
        {t(title)}
      </SectionTitle>
      <p className="m-0 text-sm text-soft">{t(text, { opponent: match.opponent })}</p>
      {match.asked && <AskedTeams gameId={game.id} teams={match.asked} />}
      {canFind && (
        <Link
          to="/jogo/$eventId/adversario"
          params={{ eventId: game.id }}
          className={stuck ? primaryClass : secondaryClass}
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
  return (
    <div className="flex flex-col gap-2">
      {contacts.length > 0 && (
        <>
          <ul aria-label={t('match.contacts')} className="m-0 flex list-none flex-col gap-3 p-0">
            {contacts.map((c) => (
              <li key={`${c.name} ${c.phone}`} className="flex flex-col gap-1.5">
                <span className="break-words text-sm text-soft">{c.name}</span>
                <div className="grid auto-cols-fr grid-flow-col gap-2">
                  <a href={`tel:${c.phone}`} aria-label={t('match.call', { name: c.name })} className={smallClass}>
                    {showPhone(c.phone)}
                  </a>
                  {isMobile(c.phone) && (
                    <a href={whatsappUrl(c.phone)} target="_blank" rel="noreferrer" aria-label={t('match.whatsappTo', { name: c.name })} className={smallClass}>
                      {t('match.whatsapp')}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="m-0 text-sm text-muted">{t('match.contactsNote')}</p>
        </>
      )}
      <Link to="/desafios/$teamId" params={{ teamId }} className={`${textLinkClass} -my-2 self-start`}>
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
  const venue = change.venue === null ? game.venue.name : [change.venue, change.address].filter(Boolean).join(' · ')
  return (
    <Panel aria-labelledby="mudanca" className={change.mine ? '' : 'border-warn!'}>
      <h2 id="mudanca" className="m-0 text-base font-semibold">
        {t(change.mine ? 'match.changeMine' : 'match.changeTheirs', { opponent })}
      </h2>
      <div>
        <p className="m-0 text-sm text-muted">{t('match.changeTo')}</p>
        <p className="m-0 text-base font-semibold">
          {longDate(change.startsAt)} · {time(change.startsAt)}–{time(change.endsAt)}
        </p>
        <p className="m-0 break-words text-base">{venue}</p>
      </div>
      <p className="m-0 text-sm text-muted">{t(change.mine ? 'match.changeMineText' : 'match.changeTheirsText', { opponent })}</p>
      {change.mine ? (
        <button type="button" disabled={busy} onClick={() => withdraw.mutate([])} className={smallClass}>
          {t('match.withdraw')}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={() => answer.mutate([true])} className={smallPrimaryClass}>
            {t('match.accept')}
          </button>
          <button type="button" disabled={busy} onClick={() => answer.mutate([false])} className={smallClass}>
            {t('match.refuse')}
          </button>
        </div>
      )}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={answer.error ?? withdraw.error} />
    </Panel>
  )
}
