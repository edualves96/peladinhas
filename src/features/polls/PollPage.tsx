import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPlus } from '@/components/icons'
import { isClosed, pollTally } from '@/data/polls'
import { usePoll, useReadAlerts, useRemindPoll, useVote } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { RemindButton } from '@/features/notifications/RemindButton'
import { relativeDay, time } from '@/lib/format'

/** One poll: my vote, everyone's, and who's missing. */
export function PollPage({ pollId }: { pollId: string }) {
  const { t } = useTranslation()
  const detail = usePoll(pollId)
  const { vote, waiting, refusal } = useVote(pollId)
  const remind = useRemindPoll(pollId)
  useReadAlerts({ pollId })

  if (!detail.data) return <LoadingScreen query={detail} />
  const { poll, team, role } = detail.data
  const { options, voted, total, left } = pollTally(poll)
  const closed = isClosed(poll)
  // My last vote missed the closing time: the server said so, or it's still on this device.
  const late = refusal === 'poll_closed' || (waiting && closed)
  const author = poll.author && [poll.author.isMe ? t('common.you') : poll.author.name, poll.author.role && `(${t(`common.${poll.author.role}`).toLowerCase()})`].filter(Boolean).join(' ')

  const header = (
    <PageHeader
      title={t('poll.title', { team: team.name })}
      back={
        <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )

  return (
    <DetailScreen
      header={header}
      footer={
        role.isStaff ? (
          <Link
            to="/sondagens/nova"
            className="flex h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[15px] font-semibold hover:border-muted"
          >
            <IconPlus />
            {t('teamHome.newPoll')}
          </Link>
        ) : undefined
      }
    >
      <div>
        <h1 className="m-0 break-words font-display text-[30px] font-bold leading-[1.05]">{poll.question}</h1>
        <div className="mt-1.5 text-[13px] text-muted">
          {[author, t(closed ? 'poll.closedOn' : 'poll.closes', { when: `${relativeDay(poll.closesAt)}, ${time(poll.closesAt)}` }), t('poll.single')].filter(Boolean).join(' · ')}
        </div>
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
              className={`relative flex flex-col gap-1.5 overflow-hidden rounded-xl border bg-surface px-3.5 py-3 text-left disabled:cursor-default ${mine ? 'border-accent' : `border-line ${closed ? '' : 'hover:border-muted'}`}`}
            >
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 ${mine ? 'bg-[#2b3a12]' : 'bg-surface-2'}`} style={{ width: `${o.pct}%` }} />
              <span className="relative flex w-full items-center justify-between gap-3">
                <span className="min-w-0 break-words text-[15px] font-semibold">{o.label}</span>
                <span className="font-display text-[22px] font-bold leading-none">{o.count}</span>
              </span>
              {o.voters.length > 0 && (
                <span className="relative flex flex-wrap gap-1">
                  {o.voters.map((v) => (
                    <span
                      key={v.id}
                      title={v.name || t('poll.leftTeam')}
                      className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full border bg-[#2a3340] px-1 text-[9px] font-bold text-soft ${v.isMe ? 'border-accent' : 'border-line'}`}
                    >
                      <span aria-hidden="true">{v.isMe ? t('common.you') : v.initials}</span>
                      <span className="sr-only">{v.isMe ? t('common.you') : v.name || t('poll.leftTeam')}</span>
                    </span>
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div role="status" className="contents">
        {(waiting || late) && <p className="m-0 text-[13px] font-semibold text-warn-ink">{t(late ? 'poll.tooLate' : 'poll.waiting')}</p>}
      </div>
      {refusal && !late && <ErrorNotice error={new RefusedError(refusal)} />}

      <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3">
        <div className="text-[13px]">
          <b>{voted}</b> {t('poll.votedOf', { total })}
          <div className="mt-0.5 text-xs text-muted">{left > 0 ? t(closed ? 'poll.missed' : 'poll.left', { count: left }) : t('poll.allVoted')}</div>
        </div>
        {role.isStaff && !closed && poll.voters.some((v) => !v.isMe && v.optionId === null) && <RemindButton remindedAt={poll.remindedAt} until={poll.closesAt} remind={remind} />}
      </div>

      <p className="m-0 text-xs leading-relaxed text-muted">{t('poll.noChat')}</p>
    </DetailScreen>
  )
}
