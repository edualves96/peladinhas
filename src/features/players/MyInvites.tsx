import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowDay, RowText, Section, Todo } from '@/components/bits'
import { currentInvites, type MyInviteVM } from '@/data/players'
import { useMyInvites } from '@/data/queries'
import { dayOfMonth, euros, time, weekdayShort } from '@/lib/format'

/** On Início: games other teams invited me to. Nothing when there are none. */
export function MyInvites() {
  const { t } = useTranslation()
  const invites = currentInvites(useMyInvites().data ?? [])
  if (invites.length === 0) return null
  return (
    <Section title={t('invited.section')}>
      <List>
        {invites.map((invite) => (
          <InviteLink key={invite.gameId} invite={invite} />
        ))}
      </List>
    </Section>
  )
}

function InviteLink({ invite: { gameId, team, startsAt, details, status, cancelled } }: { invite: MyInviteVM }) {
  const { t } = useTranslation()
  return (
    <Link to="/jogo/$eventId" params={{ eventId: gameId }} className={rowClass}>
      <RowDay top={weekdayShort(startsAt)} day={dayOfMonth(startsAt)} />
      <RowText title={team} className={cancelled ? 'text-muted line-through' : ''}>
        {cancelled ? <span className="font-semibold text-danger">{t('game.cancelled')}</span> : status === 'pending' ? <Todo>{t('invited.answer')}</Todo> : t('teamHome.mine.going')}
        {` · ${[time(startsAt), details && details.eachCents > 0 && euros(details.eachCents), details?.venue.name].filter(Boolean).join(' · ')}`}
      </RowText>
      <RowArrow />
    </Link>
  )
}
