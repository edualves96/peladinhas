import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { IconChevron, IconScale, IconSearch } from '@/components/icons'
import { tally, type GameDetailVM } from '@/data/games'
import { useAction, useEventDetail } from '@/data/queries'
import { useOnline } from '@/lib/useOnline'

/** Demo only, until their milestones land: find a player (M6) and even sides (M7). */
export function DemoGameExtras({ detail: { game, role } }: { detail: GameDetailVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const { data } = useEventDetail(game.id)
  const { missing } = tally(game)
  if (!data || game.kind !== 'game' || game.cancelled) return null
  const { lineup, pendingInvites, isPast } = data
  return (
    <>
      {missing > 0 && !isPast && (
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
          {pendingInvites > 0 && <div className="text-xs font-semibold text-warn-ink">{t('game.invitesPending', { count: pendingInvites })}</div>}
        </section>
      )}

      {role.isStaff && (
        <Link
          to="/jogo/$eventId/equilibrar"
          params={{ eventId: game.id }}
          className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 text-[15px] font-semibold hover:border-muted"
        >
          <IconScale className="text-muted" />
          <span className="flex-1">{t('balance.title')}</span>
          <IconChevron className="text-muted" />
        </Link>
      )}

      {lineup && (
        <Panel>
          <SectionLabel>{t('game.lineupTitle')}</SectionLabel>
          {lineup.mySide && <div className="text-sm font-semibold text-accent">{t(lineup.mySide === 'bibs' ? 'game.youBibs' : 'game.youNoBibs')}</div>}
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            {(['bibs', 'noBibs'] as const).map((side) => (
              <div key={side}>
                <div className="mb-1 flex items-center gap-2 font-bold">
                  <span className={`h-3 w-3 rounded-[3px] ${side === 'bibs' ? 'bg-accent' : 'bg-[#e6eaf0]'}`} />
                  {t(side === 'bibs' ? 'game.bibs' : 'game.noBibs')}
                </div>
                <ul className="m-0 list-none p-0 text-soft">
                  {lineup[side].map((n, i) => (
                    <li key={i} className="py-0.5">
                      {n}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </>
  )
}

/** Demo only, until notifications (M3): pretends to nudge whoever hasn't answered. */
export function DemoRemindButton({ gameId }: { gameId: string }) {
  const { t } = useTranslation()
  const { data } = useEventDetail(gameId)
  const remind = useAction((api) => api.remind('event', gameId))
  if (!data || data.isPast) return null
  return (
    <button
      type="button"
      disabled={data.reminded}
      onClick={() => remind.mutate([])}
      className="h-10 self-start rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold text-accent disabled:text-muted"
    >
      {data.reminded ? t('game.reminded') : t('game.remind')}
    </button>
  )
}
