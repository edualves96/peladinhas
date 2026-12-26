import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { IconChevron, IconScale } from '@/components/icons'
import type { GameDetailVM } from '@/data/games'
import { useAction, useEventDetail } from '@/data/queries'

/** Demo only, until its milestone lands: even sides (M7). */
export function DemoGameExtras({ detail: { game, role } }: { detail: GameDetailVM }) {
  const { t } = useTranslation()
  const { data } = useEventDetail(game.id)
  if (!data || game.kind !== 'game' || game.cancelled) return null
  const { lineup } = data
  return (
    <>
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

/** Demo only: pretends to nudge whoever hasn't answered. */
export function DemoRemindButton({ gameId }: { gameId: string }) {
  const { t } = useTranslation()
  const { data } = useEventDetail(gameId)
  const remind = useAction((api) => api.remindGame(gameId))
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
