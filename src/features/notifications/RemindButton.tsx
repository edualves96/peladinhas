import type { UseMutationResult } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { plainRowClass, rowClass, RowText } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { smallClass } from '@/components/ui'
import { nextReminder } from '@/data/games'
import type { Reminder } from '@/data/polls'
import { relativeDay, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

interface Props {
  remindedAt?: string | null
  /** When it's too late to answer: a game starts, a poll closes. Never, for a payment. */
  until?: string
  remind: Pick<UseMutationResult<Reminder, Error, void>, 'data' | 'error' | 'isPending' | 'mutate'>
  /** As a row of a list, with who it's for under it. */
  row?: string
}

/** "Lembrar quem falta", in a game, a poll or a payment: nudges whoever hasn't answered, or still owes, once every 12 hours. */
export function RemindButton({ remindedAt, until, remind, row }: Props) {
  const { t } = useTranslation()
  const online = useOnline()
  const next = nextReminder({ remindedAt })
  const moment = (d: Date | string) => ({ day: relativeDay(d), time: time(d) })

  if (next) {
    // Sent a moment ago on this screen: say to how many, and if it's waiting for the morning.
    const sent = remind.data
    const waits = sent && new Date(sent.sendsAt).getTime() - new Date(remindedAt!).getTime() > 60_000
    const said = (
      <p className="m-0 text-sm text-muted" role="status">
        {sent && `${waits ? t('remind.waits', { count: sent.people, ...moment(sent.sendsAt) }) : t('remind.sent', { count: sent.people })} `}
        {!!sent?.withoutPush && `${t('remind.withoutPush', { count: sent.withoutPush })} `}
        {!sent && `${t('remind.already', moment(remindedAt!))} `}
        {(!until || next.getTime() < new Date(until).getTime()) && t('remind.again', moment(next))}
      </p>
    )
    return row === undefined ? said : <div className={plainRowClass}>{said}</div>
  }
  if (row !== undefined)
    return (
      <div>
        <button type="button" disabled={!online || remind.isPending} onClick={() => remind.mutate()} className={rowClass}>
          <RowText title={t('remind.button')}>{online ? row : t('offline.needed')}</RowText>
        </button>
        {remind.error && (
          <div className="px-3.5 pb-3">
            <ErrorNotice error={remind.error} />
          </div>
        )}
      </div>
    )
  return (
    <div className="flex flex-col gap-2">
      <button type="button" disabled={!online || remind.isPending} onClick={() => remind.mutate()} className={`${smallClass} self-start`}>
        {t('remind.button')}
      </button>
      {!online && <p className="m-0 text-sm text-muted">{t('offline.needed')}</p>}
      <ErrorNotice error={remind.error} />
    </div>
  )
}
