import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowText, Section, Todo } from '@/components/bits'
import { IconPlus } from '@/components/icons'
import { textLinkClass } from '@/components/ui'
import { isClosed, pollTally, type PollVM } from '@/data/polls'
import { usePolls, useVote } from '@/data/queries'
import { relativeDay } from '@/lib/format'

/** On Início and Equipa: the team's open polls, and how the ones from the last week ended. */
export function PollsSection({ from }: { from?: 'team' }) {
  const { t } = useTranslation()
  const { data } = usePolls()
  if (!data || (data.polls.length === 0 && !data.role.isStaff && !from)) return null
  return (
    <Section
      title={t('teamHome.polls')}
      action={
        data.role.isStaff && (
          <Link to="/sondagens/nova" state={{ from }} className={textLinkClass}>
            <IconPlus size={16} />
            {t('teamHome.newPoll')}
          </Link>
        )
      }
    >
      {data.polls.length === 0 ? (
        <p className="m-0 text-sm text-muted">{t('teamHome.noPolls')}</p>
      ) : (
        <List>
          {data.polls.map((poll) => (
            <PollLink key={poll.id} poll={poll} from={from} />
          ))}
        </List>
      )}
    </Section>
  )
}

function PollLink({ poll, from }: { poll: PollVM; from?: 'team' }) {
  const { t } = useTranslation()
  const { voted, mine } = pollTally(poll)
  const { waiting } = useVote(poll.id)
  const closed = isClosed(poll)
  const details = [t(closed ? 'poll.closedOn' : 'poll.closes', { when: relativeDay(poll.closesAt) }), t('teamHome.votes', { count: voted })].join(' · ')
  return (
    <Link to="/sondagem/$pollId" params={{ pollId: poll.id }} state={{ from }} className={rowClass}>
      <RowText title={poll.question} className={closed ? 'text-soft' : ''}>
        {!closed && (waiting ? t('teamHome.voteWaiting') : mine ? t('teamHome.voted') : <Todo>{t('teamHome.vote')}</Todo>)}
        {!closed && ' · '}
        {details}
      </RowText>
      <RowArrow />
    </Link>
  )
}
