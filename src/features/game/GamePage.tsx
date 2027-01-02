import { Link } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, List, LoadingScreen, Notice, PageHeader, Panel, rowClass, RowArrow, RowText, Section, SectionTitle } from '@/components/bits'
import { ask } from '@/components/ask'
import { ErrorNotice } from '@/components/ErrorNotice'
import { focusWrong, useField } from '@/components/fields'
import { IconClose, IconLink, IconPlus } from '@/components/icons'
import { smallClass, smallPrimaryClass, textLinkClass, TextInput } from '@/components/ui'
import { answering, canFindPlayers, isOpen, tally, type GameDetailVM, type GameVM, type GuestVM, type PlayerVM, type RsvpStatus } from '@/data/games'
import { isGamePaused } from '@/data/plan'
import { useGame, useGameAction, useMyInvites, useReadAlerts, useRemind, useTeamPlan } from '@/data/queries'
import { confirmedSides } from '@/data/sides'
import { RefusedError } from '@/data/teams'
import { RemindButton } from '@/features/notifications/RemindButton'
import { IS_DEMO } from '@/lib/demoMode'
import { euros, longDate } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { AnswerPanel } from './AnswerPanel'
import { DemoRemindRow } from './DemoRemindRow'
import { against } from '@/features/match/against'
import { MatchPanel } from '@/features/match/MatchPanel'
import { ResultPanel } from '@/features/match/ResultPanel'
import { InvitedGamePage } from '@/features/players/InvitedGamePage'
import { linkTeam } from '@/data/liveTournaments'
import { DayPanel } from '@/features/tournament/DayPanel'
import { useTournamentAction } from '@/features/tournament/hooks'
import { FindPlayerRow } from './FindPlayerRow'
import { GameHeading } from './GameHeading'
import { GamePayment } from './GamePayment'
import { MakeSidesRow, SidesPanel, useCanMakeSides } from './SidesPanel'

function RemindGame({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  return <RemindButton remindedAt={game.remindedAt} until={game.startsAt} remind={useRemind(game.id)} row={t('teamHome.silent', { count: tally(game).noAnswer })} />
}

/** One game or training: when, where, my answer, and who's coming. */
export function GamePage({ eventId }: { eventId: string }) {
  const detail = useGame(eventId)
  const invites = useMyInvites()
  useReadAlerts({ gameId: eventId })

  // Not one of my teams' games, but another team invited me to it. Offline, only the saved list knows.
  if (!detail.data && (detail.error instanceof RefusedError || invites.data?.some((i) => i.gameId === eventId))) return <InvitedGamePage eventId={eventId} />
  if (!detail.data) return <LoadingScreen query={detail} gone="game" />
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
  const begun = state === 'started' || state === 'over'
  const canMakeSides = useCanMakeSides(detail, paused)

  async function copyLink() {
    await navigator.clipboard?.writeText(window.location.href).catch(() => undefined)
    setCopied(true)
  }

  const header = (
    <PageHeader
      where={`${t(isGame ? 'teamHome.game' : 'teamHome.training')} · ${team.name}`}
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

  const groups: { status: RsvpStatus | null; label: string }[] = [
    { status: 'going', label: t('rsvp.going') },
    { status: 'maybe', label: t('rsvp.maybe') },
    { status: 'not_going', label: t('rsvp.not_going') },
    { status: null, label: t('rsvp.none') },
  ]

  const attendance = !game.cancelled && (
    <Panel aria-labelledby="pres">
      <SectionTitle id="pres" className="sr-only">
        {t('game.attendance')}
      </SectionTitle>
      <AnswerPanel game={game} paused={paused} />
      {isGame && canChange && tally(game).missing === 0 && <p className="m-0 text-sm text-muted">{t('game.extraNote')}</p>}
    </Panel>
  )

  const silent = game.players.filter((p) => p.status === null)
  const find = canFindPlayers(game) && !paused
  // Against other teams, the whole team is one side.
  const makeSides = !match && !day && !confirmedSides(game) && canMakeSides
  const remind = IS_DEMO ? silent.length > 0 && !game.cancelled : role.isStaff && canChange && silent.some((p) => !p.isMe)

  return (
    <DetailScreen header={header}>
      {copied && <Notice>{t('game.linkCopied')}</Notice>}
      {game.cancelled && (
        <Notice tone="warn">
          <strong>{t('game.cancelled')}.</strong>{' '}
          {match?.linked ? t(match.cancelledByOpponent ? 'match.cancelledByOpponent' : 'match.cancelledByUs', { opponent: match.opponent }) : t('game.cancelledNote')}
        </Notice>
      )}

      <GameHeading
        startsAt={game.startsAt}
        endsAt={game.endsAt}
        venue={game.venue}
        about={match ? against(t, match.opponent, begun) : day && (day.name ?? t('tournament.one'))}
        repeats={game.repeats}
        cancelled={game.cancelled}
        // Without a price, a tournament isn't free: nobody has said what each one pays.
        cost={game.costCents > 0 ? t(day ? 'tournament.day.cost' : match ? 'match.cost' : 'game.cost', { total: euros(game.costCents), each: euros(tally(game).costEachCents) }) : !day && t('game.free')}
      />

      {!begun && attendance}
      {!IS_DEMO && <ResultPanel detail={detail} paused={paused} />}
      {!IS_DEMO && <MatchPanel detail={detail} paused={paused} />}
      {!IS_DEMO && day && <DayPanel day={day} />}
      {begun && attendance}

      {(find || makeSides || remind) && (
        <List>
          {find && <FindPlayerRow game={game} />}
          {makeSides && <MakeSidesRow game={game} />}
          {remind && (IS_DEMO ? <DemoRemindRow gameId={game.id} silent={silent.length} /> : <RemindGame game={game} />)}
        </List>
      )}
      {!match && !day && <SidesPanel detail={detail} canMake={canMakeSides} />}
      {(game.paymentId || !paused) && <GamePayment game={game} />}

      {groups.map(({ status, label }) => {
        const people = game.players.filter((p) => p.status === status)
        const guests = status === 'going' ? game.guests : []
        const count = people.length + guests.length
        const canAdd = status === 'going' && canChange
        if (count === 0 && !canAdd) return null
        return (
          <section key={status ?? 'none'} aria-labelledby={`r-${status}`}>
            <SectionTitle id={`r-${status}`}>
              {label} <span className="font-normal text-muted">{count}</span>
            </SectionTitle>
            {count > 0 && (
              <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
                {people.map((p) => (
                  <Player key={p.id} player={p} />
                ))}
                {guests.map((g) => (
                  <Guest key={g.id} guest={g} canChange={canChange} />
                ))}
              </ul>
            )}
            {canAdd && <AddGuest gameId={game.id} />}
          </section>
        )
      })}

      {role.isStaff && !['started', 'over'].includes(state) && (day ? <ManageDay game={game} paused={paused} /> : <Manage game={game} paused={paused} />)}
    </DetailScreen>
  )
}

/** Captain and admin, on a day of a tournament: how many players, the price and the deadline. The rest is the organiser's, but the games can leave the team. */
function ManageDay({ game, paused }: { game: GameVM; paused: boolean }) {
  const { t } = useTranslation()
  const online = useOnline()
  const takeOut = useTournamentAction((entryId: string) => linkTeam(entryId, null))
  const { entry, name } = game.tournament!
  if (game.cancelled) return null
  return (
    <Section title={t('game.manage')}>
      <p className="m-0 text-sm text-muted">{t('tournament.day.theirs')}</p>
      <List>
        {!paused && (
          <Link to="/jogo/$eventId/editar" params={{ eventId: game.id }} className={rowClass}>
            <RowText title={t('tournament.day.edit')} />
            <RowArrow />
          </Link>
        )}
        <PitchRow game={game} />
        {entry && (
          <button
            type="button"
            disabled={!online || takeOut.isPending}
            onClick={async () => (await ask(t('tournament.entry.confirmTakeOut', { name }), t('tournament.entry.unlink'))) && takeOut.mutate(entry.id)}
            className={rowClass}
          >
            <RowText title={t('tournament.entry.takeOut')} className="text-danger" />
          </button>
        )}
      </List>
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={takeOut.error} />
    </Section>
  )
}

function PitchRow({ game: { id, venue } }: { game: GameVM }) {
  const { t } = useTranslation()
  if (!venue.id) return null
  return (
    <Link to="/jogo/$eventId/mapa" params={{ eventId: id }} className={rowClass}>
      <RowText title={t(venue.pin ? 'game.movePin' : 'game.markPin')} />
      <RowArrow />
    </Link>
  )
}

function Player({ player: p }: { player: PlayerVM }) {
  const { t } = useTranslation()
  return (
    <li className={`min-w-0 break-words ${p.isMe ? 'font-semibold' : ''}`}>
      {p.isMe ? t('common.you') : p.name || t('game.formerMember')}
      {p.late && p.status && <span className="text-sm font-normal text-warn"> {t('game.late')}</span>}
    </li>
  )
}

function Guest({ guest: g, canChange }: { guest: GuestVM; canChange: boolean }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const remove = useGameAction((api) => api.removeGuest(g.id))
  return (
    <li className="min-w-0 break-words">
      {g.name}{' '}
      <span className="text-sm text-muted">
        {!g.addedBy ? t(g.playerId ? 'game.found' : 'common.guest') : g.addedBy.isMe ? t(g.playerId ? 'game.foundByMe' : 'game.guestOfMe') : t(g.playerId ? 'game.foundBy' : 'game.guestOf', { name: g.addedBy.name })}
      </span>
      {g.canRemove && canChange && online && (
        <button
          type="button"
          aria-label={t('game.removeGuest', { name: g.name })}
          disabled={remove.isPending}
          onClick={async () => (await ask(t(g.playerId ? 'game.confirmRemoveFound' : 'game.confirmRemoveGuest', { name: g.name }), t('team.remove'))) && remove.mutate([])}
          className="-my-2.5 inline-flex h-11 w-11 items-center justify-center rounded-full align-middle text-muted hover:bg-surface-2 hover:text-ink"
        >
          <IconClose size={16} />
        </button>
      )}
      <ErrorNotice error={remove.error} />
    </li>
  )
}

function AddGuest({ gameId }: { gameId: string }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const add = useGameAction((api, name: string) => api.addGuest(gameId, name))
  const [name, setName] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const field = useField(invalid && t('game.guestError'))

  if (name === null) {
    return (
      <button type="button" onClick={() => setName('')} className={textLinkClass}>
        <IconPlus size={16} />
        {t('game.addGuest')}
      </button>
    )
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const short = (name ?? '').trim().length < 2
    setInvalid(short)
    if (short) focusWrong(event.currentTarget)
    else add.mutate([name!], { onSuccess: () => setName(null) })
  }

  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <label className="flex flex-col gap-2 text-sm font-semibold text-soft">
        {t('game.guestName')}
        <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" autoFocus {...field.input} />
      </label>
      {field.error}
      {!invalid && <ErrorNotice error={add.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setName(null)} className={smallClass}>
          {t('profilePage.cancel')}
        </button>
        <button type="submit" disabled={!online || add.isPending} className={smallPrimaryClass}>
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
  const cancel = async () => {
    const question = t(linked ? 'match.confirmCancel' : 'game.confirmCancel', { when: longDate(game.startsAt).toLowerCase() })
    if (await ask(question, t(game.kind === 'game' ? 'game.cancelGame' : 'game.cancelTraining'))) setCancelled.mutate([true])
  }
  return (
    <Section title={t('game.manage')}>
      <List>
        {game.cancelled ? (
          <button type="button" disabled={busy || paused} onClick={() => setCancelled.mutate([false])} className={rowClass}>
            <RowText title={t('game.restore')} />
          </button>
        ) : (
          <>
            {!paused && (
              <Link to="/jogo/$eventId/editar" params={{ eventId: game.id }} className={rowClass}>
                <RowText title={t('game.edit')} />
                <RowArrow />
              </Link>
            )}
            <PitchRow game={game} />
          </>
        )}
        {game.repeats && (
          <button type="button" disabled={busy} onClick={async () => (await ask(t('game.confirmStop'), t('game.stop'))) && stop.mutate([])} className={rowClass}>
            <RowText title={t('game.stop')} />
          </button>
        )}
        {!game.cancelled && (
          <button type="button" disabled={busy} onClick={() => void cancel()} className={rowClass}>
            <RowText title={t('game.cancel')} className="text-danger" />
          </button>
        )}
      </List>
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={setCancelled.error ?? stop.error} />
    </Section>
  )
}
