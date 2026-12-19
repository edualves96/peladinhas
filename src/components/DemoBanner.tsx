import { useTranslation } from 'react-i18next'
import { confirmAndResetDemo } from '@/data/queries'

/**
 * Shown on every screen of the demo build, so nobody mistakes it for the real thing.
 * "Recomeçar" puts the demo back to how it started, so the next person can try it from scratch.
 */
export function DemoBanner() {
  const { t } = useTranslation()
  return (
    <div role="note" className="mx-4 mt-3 flex items-center gap-3 rounded-xl border border-line bg-surface py-1.5 pl-3 pr-1.5 text-xs text-soft lg:mx-auto lg:w-full lg:max-w-6xl">
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-accent">{t('demo.label')}</span> · {t('demo.banner')}
      </span>
      <button
        type="button"
        onClick={() => confirmAndResetDemo(t('profilePage.resetConfirm'))}
        aria-label={t('demo.restartLong')}
        className="h-8 shrink-0 rounded-lg border border-line px-2.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
      >
        {t('demo.restart')}
      </button>
    </div>
  )
}
