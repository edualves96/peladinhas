import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { plainRowClass, RowArrow, rowClass, RowText } from '@/components/bits'
import { tally, type GameVM } from '@/data/games'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'

/** While someone is missing: the way to a player from outside the team. */
export function FindPlayerRow({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const waiting = game.invites?.filter((i) => i.status === 'pending').length ?? 0
  const text = (
    <RowText title={t('game.findPlayer')} className={online ? '' : 'text-muted'}>
      {online ? [t('teamHome.missing', { count: tally(game).missing }), waiting > 0 && t('game.invitesPending', { count: waiting })].filter(Boolean).join(' · ') : t('offline.needed')}
    </RowText>
  )
  if (!online) return <div className={plainRowClass}>{text}</div>
  return (
    <Link to="/jogo/$eventId/encontrar" params={{ eventId: game.id }} className={rowClass}>
      {text}
      <RowArrow />
    </Link>
  )
}
