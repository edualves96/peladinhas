import { useTranslation } from 'react-i18next'
import { Panel } from '@/components/bits'
import { SecondaryButton } from '@/components/ui'
import { useAction } from '@/data/queries'

/** Demo only: a team made there has no real people to accept its link, so the admin can pretend some did. */
export function SimulateJoins() {
  const { t } = useTranslation()
  const simulate = useAction((api) => api.simulateJoins())
  return (
    <Panel aria-labelledby="fill" className="border-dashed border-accent!">
      <div>
        <h2 id="fill" className="m-0 text-base font-semibold">
          {t('team.simulateTitle')}
        </h2>
        <p className="m-0 mt-1 text-sm text-muted">{t('team.simulateText')}</p>
      </div>
      <SecondaryButton type="button" disabled={simulate.isPending} onClick={() => simulate.mutate([])}>
        {t('team.simulate')}
      </SecondaryButton>
    </Panel>
  )
}
