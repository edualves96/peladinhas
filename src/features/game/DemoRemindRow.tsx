import { useTranslation } from 'react-i18next'
import { rowClass, RowText } from '@/components/bits'
import { useAction, useEventDetail } from '@/data/queries'

/** Demo only: pretends to nudge whoever hasn't answered. */
export function DemoRemindRow({ gameId, silent }: { gameId: string; silent: number }) {
  const { t } = useTranslation()
  const { data } = useEventDetail(gameId)
  const remind = useAction((api) => api.remindGame(gameId))
  if (!data || data.isPast) return null
  return (
    <button type="button" disabled={data.reminded} onClick={() => remind.mutate([])} className={rowClass}>
      <RowText title={t('remind.button')}>{data.reminded ? t('game.reminded') : t('teamHome.silent', { count: silent })}</RowText>
    </button>
  )
}
