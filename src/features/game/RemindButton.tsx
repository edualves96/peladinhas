import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { nextReminder, type GameVM } from '@/data/games'
import { useRemind } from '@/data/queries'
import { relativeDay, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

/** "Lembrar": the captain or admin nudges whoever hasn't answered, once every 12 hours. */
export function RemindButton({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const remind = useRemind(game.id)
  const next = nextReminder(game)
  const moment = (d: Date | string) => ({ day: relativeDay(d), time: time(d) })
  const note = 'm-0 text-[13px] leading-snug text-muted'

  if (next) {
    // Sent a moment ago on this screen: say to how many, and if it's waiting for the morning.
    const sent = remind.data
    const waits = sent && new Date(sent.sendsAt).getTime() - new Date(game.remindedAt!).getTime() > 60_000
    return (
      <p className={note} role="status">
        {sent && `${waits ? t('remind.waits', { count: sent.people, ...moment(sent.sendsAt) }) : t('remind.sent', { count: sent.people })} `}
        {!!sent?.withoutPush && `${t('remind.withoutPush', { count: sent.withoutPush })} `}
        {!sent && `${t('remind.already', moment(game.remindedAt!))} `}
        {next.getTime() < new Date(game.startsAt).getTime() && t('remind.again', moment(next))}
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
