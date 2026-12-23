import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { backLinkClass } from '@/components/bits'
import { IconBell } from '@/components/icons'
import { UnreadBadge } from './UnreadBadge'

/** The bell in Início's header. Computers have it in the side menu. */
export function BellLink() {
  const { t } = useTranslation()
  return (
    <Link to="/notificacoes" aria-label={t('nav.alerts')} className={`${backLinkClass} relative -mr-2 lg:hidden`}>
      <IconBell size={22} />
      <UnreadBadge className="absolute right-0.5 top-0.5 border-2 border-bg !h-5 !min-w-5" />
    </Link>
  )
}
