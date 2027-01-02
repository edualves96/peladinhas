import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, RowArrow, rowClass, RowText, SectionTitle } from '@/components/bits'
import { secondaryClass } from '@/components/ui'
import { answering, tally, type GameDetailVM, type GameVM } from '@/data/games'
import { useRatings } from '@/data/queries'
import { SIDES, sidesNow, type Side } from '@/data/sides'

export const sideName = (side: Side) => (side === 'bibs' ? 'game.bibs' : 'game.noBibs')

export const SideMark = ({ side }: { side: Side }) => <span className={`h-3.5 w-3.5 shrink-0 rounded-full ${side === 'bibs' ? 'bg-accent' : 'bg-ink'}`} aria-hidden="true" />

/** The captain and the admin, with at least two people going. */
export function useCanMakeSides({ game, team, role }: GameDetailVM, paused: boolean) {
  const now = answering(game)
  const canMake = role.isStaff && now !== 'cancelled' && now !== 'over' && !paused && tally(game).going >= 2
  // Already on the phone when they get to the pitch, where there may be no signal.
  useRatings(team.id, canMake)
  return canMake
}

/** While there are no sides: the way to make them. */
export function MakeSidesRow({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  return (
    <Link to="/jogo/$eventId/equilibrar" params={{ eventId: game.id }} className={rowClass}>
      <RowText title={t('balance.title')} />
      <RowArrow />
    </Link>
  )
}

/** Who plays with bibs and who doesn't: names only, by alphabet. */
export function SidesPanel({ detail: { game, role }, canMake }: { detail: GameDetailVM; canMake: boolean }) {
  const { t } = useTranslation()
  const sides = sidesNow(game)
  const now = answering(game)
  const over = now === 'over'
  if (now === 'cancelled' || !sides) return null
  const outdated = role.isStaff && !over && sides.gone.length + sides.none.length > 0
  const nameOf = (p: { name: string; isMe: boolean }) => (p.isMe ? t('common.you') : p.name || t('game.formerMember'))
  const list = (names: string[]) => names.map((n) => n || t('game.formerMember')).join(', ')

  return (
    <Panel aria-labelledby="equipas">
      <SectionTitle id="equipas">{t('game.sides')}</SectionTitle>
      {!over && sides.mine !== undefined && (
        <div className="text-sm font-semibold text-accent">{t(sides.mine === null ? 'game.youNoSide' : sides.mine === 'bibs' ? 'game.youBibs' : 'game.youNoBibs')}</div>
      )}
      {outdated && (
        <div className="text-sm leading-snug text-warn-ink">
          <strong>{t('game.sidesOutdated')}</strong>
          {sides.gone.length > 0 && ` ${t('game.sidesGone', { count: sides.gone.length, names: list(sides.gone) })}`}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 text-sm">
        {SIDES.map((side) => (
          <div key={side} className="min-w-0">
            <h3 className="m-0 mb-1 flex items-center gap-2 text-sm font-bold">
              <SideMark side={side} />
              {t(sideName(side))}
            </h3>
            <ul className="m-0 list-none p-0 text-soft">
              {sides[side].map((p) => (
                <li key={p.id} className="truncate py-0.5">
                  {nameOf(p)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {sides.none.length > 0 && (
        <div className="text-sm text-soft">
          <strong>{t('game.noSide')}:</strong> {sides.none.map(nameOf).join(', ')}
        </div>
      )}
      {canMake && (
        <Link to="/jogo/$eventId/equilibrar" params={{ eventId: game.id }} className={secondaryClass}>
          {t('game.changeSides')}
        </Link>
      )}
    </Panel>
  )
}
