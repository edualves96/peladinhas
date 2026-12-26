import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { IconSearch } from '@/components/icons'
import { tally, type GameVM } from '@/data/games'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'

/** "Faltam 3": the way to someone from outside the team. */
export function FindPlayerPanel({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const { missing } = tally(game)
  const waiting = game.invites?.filter((i) => i.status === 'pending').length ?? 0
  return (
    <section aria-labelledby="falta" className="flex flex-col gap-2.5 rounded-[14px] border border-[#4d4020] bg-[#1d1a10] p-3.5">
      <h2 id="falta" className="m-0 text-[15px] font-bold text-warn-ink">
        {t('game.missingTitle', { count: missing })}
      </h2>
      {online ? (
        <Link
          to="/jogo/$eventId/encontrar"
          params={{ eventId: game.id }}
          className="flex h-12 items-center justify-center gap-2 rounded-[10px] bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover"
        >
          <IconSearch />
          {t('game.findPlayer')}
        </Link>
      ) : (
        <div className="flex h-12 items-center justify-center rounded-[10px] bg-line text-sm font-semibold text-soft">{t('game.findNeedsOnline')}</div>
      )}
      <div className="text-xs leading-snug text-[#c9b98e]">{t('game.findHint', { venue: game.venue.name })}</div>
      {waiting > 0 && <div className="text-xs font-semibold text-warn-ink">{t('game.invitesPending', { count: waiting })}</div>}
    </section>
  )
}
