import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { IconChevron, IconScale } from '@/components/icons'
import { answering, tally, type GameDetailVM } from '@/data/games'
import { useRatings } from '@/data/queries'
import { SIDES, sidesNow, type Side } from '@/data/sides'

export const sideName = (side: Side) => (side === 'bibs' ? 'game.bibs' : 'game.noBibs')

export const SideMark = ({ side }: { side: Side }) => <span className={`h-3.5 w-3.5 shrink-0 rounded-[3px] ${side === 'bibs' ? 'bg-accent' : 'bg-[#e6eaf0]'}`} aria-hidden="true" />

/** Who plays with bibs and who doesn't: names only, by alphabet. The captain and admin also get here to make them. */
export function SidesPanel({ detail: { game, team, role }, paused }: { detail: GameDetailVM; paused: boolean }) {
  const { t } = useTranslation()
  const sides = sidesNow(game)
  const now = answering(game)
  const over = now === 'over'
  const canMake = role.isStaff && now !== 'cancelled' && !over && !paused && tally(game).going >= 2
  // Already on the phone when they get to the pitch, where there may be no signal.
  useRatings(team.id, canMake)
  if (now === 'cancelled' || (!sides && !canMake)) return null
  const outdated = !!sides && role.isStaff && !over && sides.gone.length + sides.none.length > 0
  const nameOf = (p: { name: string; isMe: boolean }) => (p.isMe ? t('common.you') : p.name || t('game.formerMember'))
  const list = (names: string[]) => names.map((n) => n || t('game.formerMember')).join(', ')

  const make = canMake && (
    <Link
      to="/jogo/$eventId/equilibrar"
      params={{ eventId: game.id }}
      className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 text-[15px] font-semibold hover:border-muted"
    >
      <IconScale className="text-muted" />
      <span className="flex-1">{t(sides ? 'game.changeSides' : 'balance.title')}</span>
      <IconChevron className="text-muted" />
    </Link>
  )
  if (!sides) return make

  return (
    <Panel aria-labelledby="equipas">
      <SectionLabel id="equipas">{t('game.sides')}</SectionLabel>
      {!over && sides.mine !== undefined && (
        <div className="text-sm font-semibold text-accent">{t(sides.mine === null ? 'game.youNoSide' : sides.mine === 'bibs' ? 'game.youBibs' : 'game.youNoBibs')}</div>
      )}
      {outdated && (
        <div className="text-[13px] leading-snug text-warn-ink">
          <strong>{t('game.sidesOutdated')}</strong>
          {sides.gone.length > 0 && ` ${t('game.sidesGone', { count: sides.gone.length, names: list(sides.gone) })}`}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 text-[13px]">
        {SIDES.map((side) => (
          <div key={side} className="min-w-0">
            <h3 className="m-0 mb-1 flex items-center gap-2 text-[13px] font-bold">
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
        <div className="text-[13px] text-soft">
          <strong>{t('game.noSide')}:</strong> {sides.none.map(nameOf).join(', ')}
        </div>
      )}
      {make}
    </Panel>
  )
}
