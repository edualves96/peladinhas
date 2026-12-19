import { useTranslation } from 'react-i18next'

/** Shown on every screen of the demo build, so nobody mistakes it for the real thing. */
export function DemoBanner() {
  const { t } = useTranslation()
  return (
    <div role="note" className="mx-4 mt-3 rounded-xl border border-line bg-surface px-3 py-2 text-center text-xs text-soft">
      <span className="font-semibold text-accent">{t('demo.label')}</span> · {t('demo.banner')}
    </div>
  )
}
