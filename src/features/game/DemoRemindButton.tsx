import { useTranslation } from 'react-i18next'
import { useAction, useEventDetail } from '@/data/queries'

/** Demo only: pretends to nudge whoever hasn't answered. */
export function DemoRemindButton({ gameId }: { gameId: string }) {
  const { t } = useTranslation()
  const { data } = useEventDetail(gameId)
  const remind = useAction((api) => api.remindGame(gameId))
  if (!data || data.isPast) return null
  return (
    <button
      type="button"
      disabled={data.reminded}
      onClick={() => remind.mutate([])}
      className="h-10 self-start rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold text-accent disabled:text-muted"
    >
      {data.reminded ? t('game.reminded') : t('game.remind')}
    </button>
  )
}
