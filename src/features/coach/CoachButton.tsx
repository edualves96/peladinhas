import { useTranslation } from 'react-i18next'
import { IconWhistle } from '@/components/icons'
import { useCoachStatus } from '@/data/queries'
import { useOpenCoach } from './open'

/** Opens The Coach. With its name until it's been used once, and then only the whistle. `raised` when there's a bar at the bottom on computers too. */
export function CoachButton({ raised }: { raised?: boolean }) {
  const { t } = useTranslation()
  const open = useOpenCoach()
  const status = useCoachStatus().data
  if (!status?.on) return null
  return (
    <button
      type="button"
      onClick={open}
      aria-label={t('coach.open')}
      aria-haspopup="dialog"
      className={`absolute bottom-full right-4 mb-3 inline-flex h-14 items-center justify-center gap-2 rounded-full bg-accent font-bold text-bg shadow-[0_6px_20px_rgb(0_0_0/0.55)] transition-colors hover:bg-accent-hover lg:fixed lg:right-6 lg:mb-0 ${raised ? 'lg:bottom-28' : 'lg:bottom-6'} ${status.accepted ? 'w-14' : 'px-5'}`}
    >
      <IconWhistle size={26} />
      {!status.accepted && <span className="text-[15px]">{t('coach.name')}</span>}
    </button>
  )
}
