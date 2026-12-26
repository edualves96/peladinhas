import { useTranslation } from 'react-i18next'
import { useProfileExtras } from '@/data/queries'

/** Demo only: the player's numbers. */
export function DemoProfileSections() {
  const { t } = useTranslation()
  const extras = useProfileExtras()
  if (!extras.data) return null
  const { stats } = extras.data
  return (
    <div className="grid grid-cols-3 rounded-[14px] border border-line bg-surface">
      <Stat value={String(stats.games)} label={t('profilePage.games')} />
      <Stat value={stats.attendancePct === null ? '—' : `${stats.attendancePct}%`} label={t('profilePage.attendance')} accent className="border-x border-line" />
      <Stat value={String(stats.teams)} label={t('profilePage.teams')} />
    </div>
  )
}

function Stat({ value, label, accent, className = '' }: { value: string; label: string; accent?: boolean; className?: string }) {
  return (
    <div className={`p-2.5 text-center ${className}`}>
      <div className={`font-display text-[26px] font-bold leading-none ${accent ? 'text-accent' : ''}`}>{value}</div>
      <div className="mt-1 text-[11px] text-muted">{label}</div>
    </div>
  )
}
