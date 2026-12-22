import { useTranslation } from 'react-i18next'
import { useAction } from '@/data/queries'

/** Demo only: a team made there has no real people to accept its link, so the admin can pretend some did. */
export function SimulateJoins() {
  const { t } = useTranslation()
  const simulate = useAction((api) => api.simulateJoins())
  return (
    <section aria-labelledby="fill" className="flex flex-col gap-2.5 rounded-[14px] border border-dashed border-accent bg-surface p-3.5">
      <h2 id="fill" className="m-0 text-[15px] font-bold">
        {t('team.simulateTitle')}
      </h2>
      <p className="m-0 text-[13px] leading-snug text-muted">{t('team.simulateText')}</p>
      <button
        type="button"
        disabled={simulate.isPending}
        onClick={() => simulate.mutate([])}
        className="h-11 rounded-[10px] border border-line bg-surface-2 px-3 text-sm font-semibold hover:border-muted disabled:opacity-50"
      >
        {t('team.simulate')}
      </button>
    </section>
  )
}
