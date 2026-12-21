import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { IconPlus } from '@/components/icons'
import { useAction, usePoll } from '@/data/queries'
import { shortDate } from '@/lib/format'

export function PollPage({ pollId }: { pollId: string }) {
  const { t } = useTranslation()
  const poll = usePoll(pollId)
  const vote = useAction((api, optionId: string | null) => api.votePoll(pollId, optionId))
  const remind = useAction((api) => api.remind('poll', pollId))

  if (!poll.data) return <LoadingScreen failed={poll.isError} />
  const p = poll.data
  const left = Math.max(0, p.memberCount - p.voted)

  const header = (
    <PageHeader
      title={t('poll.title', { team: p.team.name })}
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
        p.role.isStaff ? (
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
        <h1 className="m-0 font-display text-[30px] font-bold leading-[1.05]">{p.question}</h1>
        <div className="mt-1.5 text-[13px] text-muted">
          {[p.authorRole ? `${p.author} (${p.authorRole})` : p.author, p.closed ? t('poll.closedShort') : t('poll.closes', { when: shortDate(p.closesAt).toLowerCase() }), t('poll.single')].join(' · ')}
        </div>
      </div>

      {p.closed && <Notice tone="warn">{t('poll.closed')}</Notice>}

      <div role="group" aria-label={t('poll.options')} className="flex flex-col gap-2">
        {p.options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.mine}
            disabled={p.closed}
            onClick={() => vote.mutate([o.mine ? null : o.id])}
            className={`relative flex flex-col gap-1.5 overflow-hidden rounded-xl border bg-surface px-3.5 py-3 text-left disabled:cursor-default ${o.mine ? 'border-accent' : 'border-line hover:border-muted'}`}
          >
            <span aria-hidden="true" className={`absolute inset-y-0 left-0 ${o.mine ? 'bg-[#2b3a12]' : 'bg-surface-2'}`} style={{ width: `${o.pct}%` }} />
            <span className="relative flex w-full items-center justify-between">
              <span className="text-[15px] font-semibold">{o.label}</span>
              <span className="font-display text-[22px] font-bold leading-none">{o.count}</span>
            </span>
            {o.voters.length > 0 && (
              <span className="relative flex flex-wrap gap-1">
                {o.voters.map((v) => (
                  <span
                    key={v.id}
                    className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full border bg-[#2a3340] px-1 text-[9px] font-bold text-soft ${v.isMe ? 'border-accent' : 'border-line'}`}
                  >
                    {v.initials}
                  </span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3">
        <div className="text-[13px]">
          <b>{p.voted}</b> {t('poll.votedOf', { total: p.memberCount })}
          <div className="mt-0.5 text-xs text-muted">{left > 0 ? t('poll.left', { count: left }) : t('poll.allVoted')}</div>
        </div>
        {left > 0 && !p.closed && (
          <button
            type="button"
            disabled={p.reminded}
            onClick={() => remind.mutate([])}
            className="h-10 rounded-[10px] border border-line bg-surface-2 px-3 text-[13px] font-semibold text-accent disabled:text-muted"
          >
            {p.reminded ? t('game.reminded') : t('poll.remind')}
          </button>
        )}
      </div>

      <p className="m-0 text-xs leading-relaxed text-muted">{t('poll.noChat')}</p>
    </DetailScreen>
  )
}
