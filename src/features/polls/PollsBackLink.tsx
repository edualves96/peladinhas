import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon } from '@/components/bits'
import { usePollsFrom } from '@/lib/pollsFrom'

/** From a poll, back to the tab it was opened from. */
export function PollsBackLink() {
  const { t } = useTranslation()
  return (
    <Link to={usePollsFrom() === 'team' ? '/equipa' : '/'} aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
}
