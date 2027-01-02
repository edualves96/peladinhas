import { useTranslation } from 'react-i18next'
import { DetailScreen, LoadingScreen, Notice, PageHeader, titleClass } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { isClosed, pollTally } from '@/data/polls'
import { usePoll, useReadAlerts, useRemindPoll, useVote } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { RemindButton } from '@/features/notifications/RemindButton'
import { relativeDay, time } from '@/lib/format'
import { PollsBackLink } from './PollsBackLink'

/** One poll: my vote, everyone's, and who's missing. */
export function PollPage({ pollId }: { pollId: string }) {
  const { t } = useTranslation()
  const detail = usePoll(pollId)
  const { vote, waiting, refusal } = useVote(pollId)
  const remind = useRemindPoll(pollId)
  useReadAlerts({ pollId })

  if (!detail.data) return <LoadingScreen query={detail} gone="poll" />
  const { poll, team, role } = detail.data
  const { options, voted, total, left } = pollTally(poll)
  const closed = isClosed(poll)
  // My last vote missed the closing time: the server said so, or it's still on this device.
  const late = refusal === 'poll_closed' || (waiting && closed)
  const author = poll.author && [poll.author.isMe ? t('common.you') : poll.author.name, poll.author.role && `(${t(`common.${poll.author.role}`).toLowerCase()})`].filter(Boolean).join(' ')

  const header = <PageHeader where={t('poll.title', { team: team.name })} back={<PollsBackLink />} />

  return (
    <DetailScreen header={header}>
      <div>
        <h1 className={titleClass}>{poll.question}</h1>
        <p className="m-0 mt-1 break-words text-base text-muted">
          {[author, t(closed ? 'poll.closedOn' : 'poll.closes', { when: `${relativeDay(poll.closesAt)}, ${time(poll.closesAt)}` }), t('poll.single')].filter(Boolean).join(' · ')}
        </p>
      </div>

      {closed && <Notice tone="warn">{t('poll.closed')}</Notice>}

      <div role="group" aria-label={t('poll.options')} className="flex flex-col gap-2">
        {options.map((o) => {
          const mine = o.voters.some((v) => v.isMe)
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={mine}
              disabled={closed}
              onClick={() => vote(mine ? null : o.id)}
              className={`relative flex min-h-14 flex-col justify-center overflow-hidden rounded-xl border bg-bg px-3.5 py-2.5 text-left disabled:cursor-default ${mine ? 'border-accent' : `border-edge ${closed ? '' : 'hover:border-muted'}`}`}
            >
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 ${mine ? 'bg-ok-line' : 'bg-surface-2'}`} style={{ width: `${o.pct}%` }} />
              <span className="relative flex w-full items-center justify-between gap-3">
                <span className="min-w-0 break-words text-base font-semibold">{o.label}</span>
                <span className="font-display text-lg font-bold">{o.count}</span>
              </span>
              {o.voters.length > 0 && <span className="relative mt-0.5 break-words text-sm text-soft">{o.voters.map((v) => (v.isMe ? t('common.you') : v.name || t('poll.leftTeam'))).join(', ')}</span>}
            </button>
          )
        })}
      </div>
      <div role="status" className="contents">
        {(waiting || late) && <p className="m-0 text-sm font-semibold text-warn-ink">{t(late ? 'poll.tooLate' : 'poll.waiting')}</p>}
      </div>
      {refusal && !late && <ErrorNotice error={new RefusedError(refusal)} />}

      <p className="m-0 text-base">
        <b>{voted}</b> {t('poll.votedOf', { total })} · {left > 0 ? t(closed ? 'poll.missed' : 'poll.left', { count: left }) : t('poll.allVoted')}
      </p>
      {role.isStaff && !closed && poll.voters.some((v) => !v.isMe && v.optionId === null) && <RemindButton remindedAt={poll.remindedAt} until={poll.closesAt} remind={remind} />}
    </DetailScreen>
  )
}
