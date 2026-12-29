import { Link } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconClock, IconEuro, IconLink, IconPin, IconPlus } from '@/components/icons'
import { ErrorText, TextInput } from '@/components/ui'
import { answering, canFindPlayers, isOpen, mapUrl, tally, type GameDetailVM, type GameVM, type GuestVM, type PlayerVM, type RsvpStatus } from '@/data/games'
import { isGamePaused } from '@/data/plan'
import { useGame, useGameAction, useMyInvites, useReadAlerts, useRemind, useTeamPlan } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { RemindButton } from '@/features/notifications/RemindButton'
import { IS_DEMO } from '@/lib/demoMode'
import { euros, everyWeekday, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { AnswerPanel, DeadlineLabel } from './AnswerPanel'
import { DemoRemindButton } from './DemoRemindButton'
import { against } from '@/features/match/against'
import { MatchPanel } from '@/features/match/MatchPanel'
import { ResultPanel } from '@/features/match/ResultPanel'
import { InvitedGamePage } from '@/features/players/InvitedGamePage'
import { linkTeam } from '@/data/liveTournaments'
import { DayPanel } from '@/features/tournament/DayPanel'
import { useTournamentAction } from '@/features/tournament/hooks'
import { FindPlayerPanel } from './FindPlayerPanel'
import { GamePayment } from './GamePayment'
import { PitchBanner } from './PitchBanner'
import { SidesPanel } from './SidesPanel'

function RemindGame({ game }: { game: GameVM }) {
  return <RemindButton remindedAt={game.remindedAt} until={game.startsAt} remind={useRemind(game.id)} />
}

/** One game or training: when, where, my answer, and who's coming. */
export function GamePage({ eventId }: { eventId: string }) {
  const detail = useGame(eventId)
  const invites = useMyInvites()
  useReadAlerts({ gameId: eventId })

  // Not one of my teams' games, but another team invited me to it. Offline, only the saved list knows.
  if (!detail.data && (detail.error instanceof RefusedError || invites.data?.some((i) => i.gameId === eventId))) return <InvitedGamePage eventId={eventId} />
  if (!detail.data) return <LoadingScreen query={detail} />
  return <TeamGame detail={detail.data} />
}

function TeamGame({ detail }: { detail: GameDetailVM }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const { game, team, role } = detail
  const { match } = game
  const day = IS_DEMO ? null : game.tournament
  const { data: plan } = useTeamPlan(team.id)
  const paused = isGamePaused(plan, game.startsAt)
  const isGame = game.kind === 'game'
  const canChange = isOpen(game) && !paused
  const state = answering(game)

  async function copyLink() {
    await navigator.clipboard?.writeText(window.location.href).catch(() => undefined)
    setCopied(true)
  }

  const header = (
    <PageHeader
      title={`${t(isGame ? 'teamHome.game' : 'teamHome.training')} · ${team.name}`}
      back={
        <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
      right={
        <button type="button" onClick={() => void copyLink()} aria-label={t('game.copyLink')} className={backLinkClass}>
          <IconLink />
        </button>
      }
    />
  )

  const groups: { status: RsvpStatus | null; label: string; dot: string }[] = [
    { status: 'going', label: t('rsvp.going'), dot: 'bg-accent' },
    { status: 'maybe', label: t('rsvp.maybe'), dot: 'bg-warn' },
    { status: 'not_going', label: t('rsvp.not_going'), dot: 'bg-danger' },
    { status: null, label: t('rsvp.none'), dot: 'bg-muted' },
  ]

  return (
    <DetailScreen header={header}>
      <PitchBanner />
      {copied && <Notice>{t('game.linkCopied')}</Notice>}
      {game.cancelled && (
        <Notice tone="warn">
          <strong>{t('game.cancelled')}.</strong>{' '}
          {match?.linked ? t(match.cancelledByOpponent ? 'match.cancelledByOpponent' : 'match.cancelledByUs', { opponent: match.opponent }) : t('game.cancelledNote')}
        </Notice>
      )}

      <div>
        {match && <div className="mb-1.5 break-words text-lg font-bold leading-tight">{against(t, match.opponent, state === 'started' || state === 'over')}</div>}
        {day && <div className="mb-1.5 break-words text-lg font-bold leading-tight">{day.name ?? t('tournament.one')}</div>}
        <div className={`font-display text-[30px] font-bold leading-[1.05] ${game.cancelled ? 'text-muted line-through' : ''}`}>
          {longDate(game.startsAt)} · {time(game.startsAt)}
        </div>
        <div className="mt-2.5 flex flex-col gap-1.5 text-sm text-soft">
          <div className="flex items-start gap-2">
            <IconPin className="mt-px shrink-0 text-muted" />
            <span className="min-w-0 flex-1 break-words">{[game.venue.name, game.venue.address].filter(Boolean).join(' · ')}</span>
            <a href={mapUrl(game.venue)} target="_blank" rel="noreferrer" className="-my-2 shrink-0 py-2 text-[13px] font-semibold text-accent hover:text-accent-hover">
              {t('game.map')}
            </a>
          </div>
          <div className="flex items-center gap-2">
            <IconClock className="shrink-0 text-muted" />
            {time(game.startsAt)}–{time(game.endsAt)}
            {game.repeats && ` · ${everyWeekday(game.startsAt)}`}
          </div>
          {/* Without a price, a tournament isn't free: nobody has said what each one pays. */}
          {!(day && game.costCents === 0) && (
            <div className="flex items-center gap-2">
              <IconEuro className="shrink-0 text-muted" />
              {game.costCents > 0
                ? t(day ? 'tournament.day.cost' : match ? 'match.cost' : 'game.cost', { total: euros(game.costCents), each: euros(tally(game).costEachCents) })
                : t('game.free')}
            </div>
          )}
        </div>
      </div>

      {!IS_DEMO && <ResultPanel detail={detail} paused={paused} />}
      {!IS_DEMO && <MatchPanel detail={detail} paused={paused} />}
      {!IS_DEMO && day && <DayPanel day={day} />}

      {!game.cancelled && (
        <Panel aria-labelledby="pres">
          <div className="flex items-center justify-between gap-3">
            <SectionLabel id="pres">{t('game.attendance')}</SectionLabel>
            <DeadlineLabel game={game} />
          </div>
          <AnswerPanel game={game} countLabel={t('game.minimum', { min: game.minPlayers })} paused={paused} />
          {isGame && canChange && <div className="text-xs text-muted">{t('game.extraNote', { min: game.minPlayers })}</div>}
        </Panel>
      )}

      {canFindPlayers(game) && !paused && <FindPlayerPanel game={game} />}
      {/* Against other teams, the whole team is one side. */}
      {!match && !day && <SidesPanel detail={detail} paused={paused} />}
      {(game.paymentId || !paused) && <GamePayment game={game} />}

      {groups.map(({ status, label, dot }) => {
        const people = game.players.filter((p) => p.status === status)
        const guests = status === 'going' ? game.guests : []
        return (
          <section key={status ?? 'none'} className="flex flex-col gap-2">
            <h3 className="m-0 flex items-center gap-2 text-[13px] font-semibold">
              <span className={`h-2 w-2 rounded-full ${dot}`} />
              {label} <span className="font-medium text-muted">{people.length + guests.length}</span>
            </h3>
            {people.length + guests.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {people.map((p) => (
                  <PlayerChip key={p.id} player={p} />
                ))}
                {guests.map((g) => (
                  <GuestChip key={g.id} guest={g} canChange={canChange} />
                ))}
              </ul>
            )}
            {status === 'going' && canChange && <AddGuest gameId={game.id} />}
            {IS_DEMO && status === null && people.length > 0 && !game.cancelled && <DemoRemindButton gameId={game.id} />}
            {!IS_DEMO && status === null && role.isStaff && canChange && people.some((p) => !p.isMe) && <RemindGame game={game} />}
          </section>
        )
      })}

      {role.isStaff && !['started', 'over'].includes(state) && (day ? <ManageDay game={game} paused={paused} /> : <Manage game={game} paused={paused} />)}
    </DetailScreen>
  )
}

const manageButton = 'flex h-11 items-center justify-center rounded-[10px] border border-line bg-surface px-3 text-sm font-semibold hover:border-muted disabled:opacity-50'

/** Captain and admin, on a day of a tournament: how many players, the price and the deadline. The rest is the organiser's, but the games can leave the team. */
function ManageDay({ game, paused }: { game: GameVM; paused: boolean }) {
  const { t } = useTranslation()
  const online = useOnline()
  const takeOut = useTournamentAction((entryId: string) => linkTeam(entryId, null))
  const { entry, name } = game.tournament!
  if (game.cancelled) return null
  return (
    <section aria-labelledby="gerir" className="mt-2 flex flex-col gap-2 border-t border-line pt-4">
      <SectionLabel id="gerir">{t('game.manage')}</SectionLabel>
      <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.day.theirs')}</p>
      {!paused && (
        <Link to="/jogo/$eventId/editar" params={{ eventId: game.id }} className={manageButton}>
          {t('tournament.day.edit')}
        </Link>
      )}
      {game.venue.id && (
        <Link to="/jogo/$eventId/mapa" params={{ eventId: game.id }} className={`${manageButton} gap-2`}>
          <IconPin size={18} className="text-muted" />
          {t(game.venue.pin ? 'game.movePin' : 'game.markPin')}
        </Link>
      )}
      {entry && (
        <button
          type="button"
          disabled={!online || takeOut.isPending}
          onClick={() => window.confirm(t('tournament.entry.confirmTakeOut', { name })) && takeOut.mutate(entry.id)}
          className={`${manageButton} text-danger`}
        >
          {t('tournament.entry.takeOut')}
        </button>
      )}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={takeOut.error} />
    </section>
  )
}

const chipClass = 'inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border bg-surface-2 pl-1 text-[13px] font-medium'

function PlayerChip({ player: p }: { player: PlayerVM }) {
  const { t } = useTranslation()
  return (
    <li className={`${chipClass} pr-2.5 ${p.isMe ? 'border-accent' : 'border-line'}`}>
      <Avatar initials={p.initials} size={24} />
      {p.isMe ? t('common.you') : p.name || t('game.formerMember')}
      {p.isCaptain && (
        <span title={t('common.captain')} className="rounded bg-warn px-1 text-[10px] font-extrabold text-bg">
          C
        </span>
      )}
      {p.late && p.status && <span className="text-[11px] font-semibold text-warn">{t('game.late')}</span>}
    </li>
  )
}

function GuestChip({ guest: g, canChange }: { guest: GuestVM; canChange: boolean }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const remove = useGameAction((api) => api.removeGuest(g.id))
  const removable = g.canRemove && canChange && online
  return (
    <li className={`${chipClass} border-line ${removable ? 'pr-0.5' : 'pr-2.5'}`}>
      <Avatar initials={g.initials} size={24} />
      <span className="min-w-0 truncate">{g.name}</span>
      <span className="min-w-0 truncate text-[11px] text-muted">
        {!g.addedBy ? t(g.playerId ? 'game.found' : 'common.guest') : g.addedBy.isMe ? t(g.playerId ? 'game.foundByMe' : 'game.guestOfMe') : t(g.playerId ? 'game.foundBy' : 'game.guestOf', { name: g.addedBy.name })}
      </span>
      {removable && (
        <button
          type="button"
          aria-label={t('game.removeGuest', { name: g.name })}
          disabled={remove.isPending}
          onClick={() => window.confirm(t(g.playerId ? 'game.confirmRemoveFound' : 'game.confirmRemoveGuest', { name: g.name })) && remove.mutate([])}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base leading-none text-muted hover:bg-line hover:text-ink"
        >
          ×
        </button>
      )}
      {remove.error && <ErrorNotice error={remove.error} />}
    </li>
  )
}

function AddGuest({ gameId }: { gameId: string }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const add = useGameAction((api, name: string) => api.addGuest(gameId, name))
  const [name, setName] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  if (name === null) {
    return (
      <button type="button" onClick={() => setName('')} className="inline-flex h-9 items-center gap-1 self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
        <IconPlus size={16} />
        {t('game.addGuest')}
      </button>
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const short = (name ?? '').trim().length < 2
    setInvalid(short)
    if (!short) add.mutate([name!], { onSuccess: () => setName(null) })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface p-3">
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
        {t('game.guestName')}
        <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" autoFocus aria-invalid={invalid} />
      </label>
      {invalid ? <ErrorText>{t('game.guestError')}</ErrorText> : <ErrorNotice error={add.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setName(null)} className="h-11 rounded-[10px] border border-line bg-surface text-sm font-semibold hover:border-muted">
          {t('profilePage.cancel')}
        </button>
        <button type="submit" disabled={!online || add.isPending} className="h-11 rounded-[10px] bg-accent text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
          {t('game.guestAdd')}
        </button>
      </div>
    </form>
  )
}

/** Captain and admin: edit, cancel or put back, and stop a weekly game. In a paused team, only cancel and stop. */
function Manage({ game, paused }: { game: GameVM; paused: boolean }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const setCancelled = useGameAction((api, cancelled: boolean) => api.setCancelled(game.id, cancelled))
  const stop = useGameAction((api) => api.stopRepeating(game.id))
  const busy = !online || setCancelled.isPending || stop.isPending
  const linked = game.match?.linked ?? false
  // Called off for both teams, and one alone can't bring it back.
  if (linked && game.cancelled) return null
  return (
    <section aria-labelledby="gerir" className="mt-2 flex flex-col gap-2 border-t border-line pt-4">
      <SectionLabel id="gerir">{t('game.manage')}</SectionLabel>
      {game.cancelled ? (
        <button type="button" disabled={busy || paused} onClick={() => setCancelled.mutate([false])} className={manageButton}>
          {t('game.restore')}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {!paused && (
            <Link to="/jogo/$eventId/editar" params={{ eventId: game.id }} className={manageButton}>
              {t('game.edit')}
            </Link>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => window.confirm(t(linked ? 'match.confirmCancel' : 'game.confirmCancel', { when: longDate(game.startsAt).toLowerCase() })) && setCancelled.mutate([true])}
            className={`${manageButton} text-danger`}
          >
            {t('game.cancel')}
          </button>
          {game.venue.id && (
            <Link to="/jogo/$eventId/mapa" params={{ eventId: game.id }} className={`${manageButton} col-span-2 gap-2`}>
              <IconPin size={18} className="text-muted" />
              {t(game.venue.pin ? 'game.movePin' : 'game.markPin')}
            </Link>
          )}
        </div>
      )}
      {game.repeats && (
        <button type="button" disabled={busy} onClick={() => window.confirm(t('game.confirmStop')) && stop.mutate([])} className="h-10 self-start text-[13px] font-semibold text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50">
          {t('game.stop')}
        </button>
      )}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={setCancelled.error ?? stop.error} />
    </section>
  )
}
