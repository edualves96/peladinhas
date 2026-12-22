import { useTranslation } from 'react-i18next'

export function OfflineBanner() {
  const { t } = useTranslation()
  return (
    <div role="status" className="mx-4 mt-3 flex items-center gap-3 rounded-xl border border-warn-line bg-warn-bg px-3 py-2.5 text-sm text-warn-ink">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="shrink-0">
        <path d="M3 3l18 18" />
        <path d="M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 4-2.4M15.5 10.6a10 10 0 0 1 3.5 2.3" />
      </svg>
      <span>{t('offline.banner')}</span>
    </div>
  )
}
