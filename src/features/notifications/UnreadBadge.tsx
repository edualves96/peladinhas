import { useTranslation } from 'react-i18next'
import { useAlerts } from '@/data/queries'

/** How many alerts I haven't seen, as a small lime dot with a number. */
export function UnreadBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const unread = useAlerts().data?.filter((a) => a.unread).length ?? 0
  if (unread === 0) return null
  return (
    <span className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold leading-none text-bg ${className}`}>
      <span aria-hidden="true">{unread > 9 ? '9+' : unread}</span>
      <span className="sr-only">{t('alerts.unread', { count: unread })}</span>
    </span>
  )
}
