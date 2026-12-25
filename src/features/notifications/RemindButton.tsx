import type { UseMutationResult } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { nextReminder } from '@/data/games'
import type { Reminder } from '@/data/polls'
import { relativeDay, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

interface Props {
  remindedAt?: string | null
  /** When it's too late to answer: a game starts, a poll closes. Never, for a payment. */
  until?: string
  remind: Pick<UseMutationResult<Reminder, Error, void>, 'data' | 'error' | 'isPending' | 'mutate'>
}

/** "Lembrar", in a game, a poll or a payment: nudges whoever hasn't answered, or still owes, once every 12 hours. */
export function RemindButton({ remindedAt, until, remind }: Props) {
  const { t } = useTranslation()
  const online = useOnline()
  const next = nextReminder({ remindedAt })
  const moment = (d: Date | string) => ({ day: relativeDay(d), time: time(d) })
  const note = 'm-0 text-[13px] leading-snug text-muted'

  if (next) {
    // Sent a moment ago on this screen: say to how many, and if it's waiting for the morning.
    const sent = remind.data
    const waits = sent && new Date(sent.sendsAt).getTime() - new Date(remindedAt!).getTime() > 60_000
    return (
      <p className={note} role="status">
        {sent && `${waits ? t('remind.waits', { count: sent.people, ...moment(sent.sendsAt) }) : t('remind.sent', { count: sent.people })} `}
        {!!sent?.withoutPush && `${t('remind.withoutPush', { count: sent.withoutPush })} `}
        {!sent && `${t('remind.already', moment(remindedAt!))} `}
        {(!until || next.getTime() < new Date(until).getTime()) && t('remind.again', moment(next))}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={!online || remind.isPending}
        onClick={() => remind.mutate()}
        className="h-10 self-start rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold text-accent hover:border-muted disabled:text-muted"
      >
        {t('remind.button')}
      </button>
      {!online && <p className={note}>{t('offline.needed')}</p>}
      <ErrorNotice error={remind.error} />
    </div>
  )
}
