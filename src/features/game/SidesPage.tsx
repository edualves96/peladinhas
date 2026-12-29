import { Link, Navigate } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconShuffle } from '@/components/icons'
import { balanceSides, seedOf, shuffleSides } from '@/data/balance'
import { answering, type GameVM } from '@/data/games'
import { useGame, useRatings, useReadAlerts, useSetSides } from '@/data/queries'
import { confirmedSides, levelOf, moved, otherSide, peopleGoing, rate, SIDES, sidesNow, type RatedPlayer, type Side, type Sides } from '@/data/sides'
import { IS_DEMO } from '@/lib/demoMode'
import { shortDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { sideName, SideMark } from './SidesPanel'

/** Captain and admin only: two even sides from the captain's scores, changed by hand if they like. */
export function SidesPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  useReadAlerts({ gameId: eventId })

  if (!detail.data) return <LoadingScreen query={detail} />
  const { game, team, role } = detail.data
  // Against other teams, the whole team is one side.
  if (game.match || game.tournament) return <Navigate to="/jogo/$eventId" params={{ eventId }} replace />
  const now = answering(game)
  if (!role.isStaff || now === 'cancelled' || now === 'over') {
    return (
      <SidesScreen eventId={eventId}>
        <Notice tone="warn">{t(!role.isStaff ? 'balance.staffOnly' : now === 'over' ? 'balance.over' : 'game.cancelled')}</Notice>
      </SidesScreen>
    )
  }
  return <MakeSides game={game} teamId={team.id} />
}

function SidesScreen({ eventId, footer, children }: { eventId: string; footer?: React.ReactNode; children: React.ReactNode }) {
  const { t } = useTranslation()
  const header = (
    <PageHeader
      title={t('balance.title')}
      back={
        <Link to="/jogo/$eventId" params={{ eventId }} aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  return (
    <DetailScreen header={header} footer={footer}>
      {children}
    </DetailScreen>
  )
}

function MakeSides({ game, teamId }: { game: GameVM; teamId: string }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const ratings = useRatings(teamId)
  const confirm = useSetSides(game)
  // What's on screen and not confirmed yet. The game is read again every minute, and that can't undo it.
  const [draft, setDraft] = useState<Sides | null>(null)
  const [seed, setSeed] = useState(() => seedOf(game.id))
  const players = useMemo(() => rate(peopleGoing(game), ratings.data ?? {}), [game, ratings.data])
  const suggested = useMemo(() => balanceSides(players, seedOf(game.id)), [players, game.id])

  if (!ratings.data) return <LoadingScreen query={ratings} />
  if (players.length < 2) {
    return (
      <SidesScreen eventId={game.id}>
        <Notice tone="warn">{t('balance.tooFew')}</Notice>
      </SidesScreen>
    )
  }

  const confirmed = confirmedSides(game)
  const sides = draft ?? confirmed ?? suggested
  const on = (side: Side) => players.filter((p) => sides[p.id] === side)
  const none = players.filter((p) => !sides[p.id])
  // After someone drops out, the captain can also say it's fine as it is.
  const gone = sidesNow(game)?.gone ?? []
  const isConfirmed = !!confirmed && gone.length === 0 && players.every((p) => sides[p.id] === confirmed[p.id])
  const guests = players.filter((p) => p.isGuest).length
  const move = (id: string) => setDraft(moved(players, sides, id))
  const shuffle = () => {
    const next = shuffleSides(players, seed, sides)
    setDraft(next.sides)
    setSeed(next.seed)
  }

  const footer = (
    <div className="flex flex-col gap-2">
      <ErrorNotice error={confirm.error} />
      {!online && <p className="m-0 text-sm text-warn-ink">{t('balance.needsOnline')}</p>}
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" onClick={shuffle} className="flex h-[50px] items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[15px] font-semibold hover:border-muted">
          <IconShuffle />
          {t('balance.shuffle')}
        </button>
        <button
          type="button"
          disabled={!online || isConfirmed || confirm.isPending || SIDES.some((side) => on(side).length === 0)}
          onClick={() => confirm.mutate(sides, { onSuccess: () => setDraft(null) })}
          className="h-[50px] rounded-xl bg-accent px-1 text-sm leading-tight font-bold text-bg hover:bg-accent-hover disabled:opacity-60 min-[360px]:text-[15px]"
        >
          {t(isConfirmed ? 'balance.sent' : 'balance.confirm')}
        </button>
      </div>
    </div>
  )

  return (
    <SidesScreen eventId={game.id} footer={footer}>
      <div className="text-[13px] leading-snug text-muted">
        {shortDate(game.startsAt)}, {time(game.startsAt)} · {t('balance.summary', { count: players.length })}
        {guests > 0 && ` ${t('balance.guests', { count: guests })}`}
      </div>
      {isConfirmed && none.length === 0 && <Notice>{t('balance.confirmed')}</Notice>}
      {gone.length > 0 && <Notice tone="warn">{t('game.sidesGone', { count: gone.length, names: gone.map((name) => name || t('game.formerMember')).join(', ') })}</Notice>}

      {players.some((p) => p.rating !== null) ? <Level players={players} sides={sides} /> : <Notice tone="warn">{t('balance.noScores')}</Notice>}

      {none.length > 0 && (
        <section aria-labelledby="sem-equipa" className="overflow-hidden rounded-[14px] border border-warn bg-surface">
          <div className="border-b border-line px-3 py-2.5">
            <h2 id="sem-equipa" className="m-0 text-sm font-bold">
              {t('game.noSide')}
            </h2>
            <p className="m-0 text-xs text-muted">{t('balance.noSideHint')}</p>
          </div>
          <PlayerList players={none} label={(name) => t('balance.place', { name })} onTap={move} />
        </section>
      )}

      <p className="m-0 text-[13px] text-soft">{t('balance.tapHint')}</p>
      <div className="grid grid-cols-2 items-start gap-2.5">
        {SIDES.map((side) => (
          <section key={side} aria-labelledby={side} className="overflow-hidden rounded-[14px] border border-line bg-surface">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
              <SideMark side={side} />
              <h2 id={side} className="m-0 min-w-0 flex-1 text-sm font-bold">
                {t(sideName(side))}
              </h2>
              <span className="text-xs font-semibold text-muted">{on(side).length}</span>
            </div>
            <PlayerList players={on(side)} label={(name) => t('balance.move', { name, side: t(sideName(otherSide(side))) })} onTap={move} />
          </section>
        ))}
      </div>

      <p className="m-0 text-xs leading-relaxed text-muted">{t('balance.note')}</p>
    </SidesScreen>
  )
}

const oneDecimal = (n: number) => n.toFixed(1).replace('.', ',')

/** How even they are, on every change. */
function Level({ players, sides }: { players: RatedPlayer[]; sides: Sides }) {
  const { t } = useTranslation()
  const bibs = levelOf(players, sides, 'bibs')
  const noBibs = levelOf(players, sides, 'no_bibs')
  const diff = Math.abs(bibs - noBibs)
  // With an odd number, one more is as even as it gets.
  const count = (side: Side) => players.filter((p) => sides[p.id] === side).length
  const more = Math.abs(count('bibs') - count('no_bibs'))
  const verdict = more > 1 ? t('balance.more', { count: more }) : t(diff < 0.5 ? 'balance.even' : diff < 1 ? 'balance.almost' : 'balance.uneven')
  return (
    <section aria-label={t('balance.levelLabel')} className="rounded-[14px] border border-line bg-surface px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="font-display text-[34px] font-bold leading-none text-accent">{oneDecimal(bibs)}</div>
        <div className="text-center" role="status">
          <div className={`text-sm font-bold ${diff < 1 && more <= 1 ? '' : 'text-warn-ink'}`}>{verdict}</div>
          <div className="text-xs font-semibold text-muted">{t('balance.level', { diff: oneDecimal(diff) })}</div>
        </div>
        <div className="font-display text-[34px] font-bold leading-none">{oneDecimal(noBibs)}</div>
      </div>
      <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded" aria-hidden="true">
        <div className="bg-accent" style={{ flex: bibs }} />
        <div className="bg-[#e6eaf0]" style={{ flex: noBibs }} />
      </div>
    </section>
  )
}

function PlayerList({ players, label, onTap }: { players: RatedPlayer[]; label: (name: string) => string; onTap: (id: string) => void }) {
  const { t } = useTranslation()
  return (
    <ul className="m-0 list-none p-0 py-1">
      {[...players]
        .sort((a, b) => b.score - a.score)
        .map((p) => {
          const name = p.isMe ? t('common.you') : p.name || t('game.formerMember')
          const about = [p.position && t(`common.positionsShort.${p.position}`), p.isCaptain && t('balance.metaCaptain'), p.isGuest && t('common.guest'), p.rating === null && t('balance.noScore')]
          return (
            <li key={p.id}>
              <button type="button" aria-label={label(name)} onClick={() => onTap(p.id)} className="flex min-h-11 w-full items-center gap-1.5 px-3 py-1.5 text-left hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{name}</span>
                  <span className="block text-[11px] text-muted">{about.filter(Boolean).join(' · ')}</span>
                </span>
                {p.rating !== null && <span className="flex h-[22px] min-w-[26px] items-center justify-center rounded-[5px] bg-line px-1 text-xs font-bold">{p.rating}</span>}
              </button>
            </li>
          )
        })}
    </ul>
  )
}
