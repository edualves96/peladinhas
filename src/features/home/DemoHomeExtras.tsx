import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { IconChevron, IconWallet } from '@/components/icons'
import { useHome } from '@/data/queries'
import { euros } from '@/lib/format'

/** Demo only, until its milestone lands (M5): the pitch money. */
export function DemoHomeExtras() {
  const { t } = useTranslation()
  const { data } = useHome()
  if (!data?.team) return null
  return (
    <Link to="/pagamentos" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
      <IconWallet className="text-muted" />
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">{t('nav.money')}</div>
        <div className="mt-0.5 text-xs text-muted">
          {data.money.kind === 'admin'
            ? [
                data.money.latestLabel && `${data.money.latestLabel}: ${data.money.owed ? t('teamHome.owedCount', { count: data.money.owed }) : t('teamHome.allPaid')}`,
                data.money.planActive ? t('teamHome.planActive') : t('teamHome.trial', { count: data.money.trialDaysLeft }),
              ]
                .filter(Boolean)
                .join(' · ')
            : data.money.owedCents > 0
              ? t('teamHome.youOwe', { amount: euros(data.money.owedCents) })
              : t('teamHome.nothingOwed')}
        </div>
      </div>
      <IconChevron className="text-muted" />
    </Link>
  )
}
