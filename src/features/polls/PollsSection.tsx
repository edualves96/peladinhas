import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron, IconPlus } from '@/components/icons'
import { isClosed, pollTally, type PollVM } from '@/data/polls'
import { usePolls, useVote } from '@/data/queries'
import { relativeDay } from '@/lib/format'

/** On Início and Equipa: the team's open polls, and how the ones from the last week ended. */
export function PollsSection({ from }: { from?: 'team' }) {
  const { t } = useTranslation()
  const { data } = usePolls()
  if (!data) return null
  return (
    <section aria-labelledby="so" className="flex flex-col gap-2">
      <div className="mt-1 flex items-center justify-between">
        <SectionLabel id="so">{t('teamHome.polls')}</SectionLabel>
        {data.role.isStaff && (
          <Link to="/sondagens/nova" state={{ from }} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
            <IconPlus size={16} />
            {t('teamHome.newPoll')}
          </Link>
        )}
      </div>
      {data.polls.length === 0 && <p className="m-0 text-sm text-muted">{t('teamHome.noPolls')}</p>}
      {data.polls.map((poll) => (
        <PollLink key={poll.id} poll={poll} from={from} />
      ))}
    </section>
  )
}

function PollLink({ poll, from }: { poll: PollVM; from?: 'team' }) {
  const { t } = useTranslation()
  const { voted, mine } = pollTally(poll)
  const { waiting } = useVote(poll.id)
  const closed = isClosed(poll)
  const details = [
    poll.author && (poll.author.isMe ? t('common.you') : poll.author.name),
    t('teamHome.votes', { count: voted }),
    t(closed ? 'poll.closedOn' : 'poll.closes', { when: relativeDay(poll.closesAt) }),
    waiting && !closed ? t('teamHome.voteWaiting') : mine && t('teamHome.voted'),
  ]
  return (
    <Link to="/sondagem/$pollId" params={{ pollId: poll.id }} state={{ from }} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
      <div className="min-w-0 flex-1">
        <div className={`break-words text-[15px] font-semibold ${closed ? 'text-soft' : ''}`}>{poll.question}</div>
        <div className="mt-0.5 text-xs text-muted">{details.filter(Boolean).join(' · ')}</div>
      </div>
      {mine || closed ? (
        <IconChevron className="shrink-0 text-muted" />
      ) : (
        <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('teamHome.vote')}</span>
      )}
    </Link>
  )
}
