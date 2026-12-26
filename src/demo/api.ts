import { byMeCaptainName, nextReminder, type Answer, type GameDetailVM, type GameInput, type GameKind, type GamesVM, type GameVM } from '@/data/games'
import {
  byMeName as byMeShare, canBeReminded, canRemind, canRemove, canSettle, latestGameFirst, splitCents, UNPAID_FOR_MS,
  type PaymentDetailVM, type PaymentInput, type PaymentsVM, type PaymentVM, type SettleAction, type ShareStatus,
} from '@/data/money'
import type { Band, FoundPlayerVM, MatchSettingsInput, MatchSettingsVM, Point } from '@/data/players'
import { byClosing, byMeName, SHOW_CLOSED_MS, type PollDetailVM, type PollInput, type PollsVM, type PollVM, type Reminder } from '@/data/polls'
import { byMeThenName, normaliseCode, RefusedError, roleOf, type InviteVM, type NewTeam, type Role, type TeamVM } from '@/data/teams'
import { everyWeekday, initials } from '@/lib/format'
import { toPosition } from '@/lib/positions'
import { balanceSides } from './balance'
import { DEMO_TEAM_ID, inviteCodeOf, JOINERS, joinTeam, nextWeekdayAt } from './seed'
import { getDemoStore, type DemoStore } from './store'
import type { DemoDb, DemoEvent, DemoExpense, DemoPoll, DemoPrefs, DemoState, DemoTeam, Position, RsvpStatus } from './types'

// Demo build only: what each screen reads and does, worked out from the in-browser database.
// The same rules as the real app apply here, not just in the screens:
// - the captain edits player scores, the captain and admin read them, members never get them;
// - only the admin manages members, only staff (admin or captain) balance sides or create polls;
// - anyone can write down that they paid for the pitch, and they or the admin confirm who has paid them back.
// When a milestone moves to Supabase, its screen keeps the same view model and only the data source changes.

export class DemoForbiddenError extends RefusedError {}

export interface PersonVM {
  id: string
  name: string
  initials: string
  position: Position | null
  isMe: boolean
  isCaptain: boolean
  isGuest: boolean
}

export interface EventCardVM {
  id: string
  kind: 'game' | 'training'
  startsAt: string
  endsAt: string
  rsvpDeadline: string
  repeats: string
  venueName: string
  venueArea: string
  surface: string
  costCents: number
  costPerPlayerCents: number
  minPlayers: number
  going: number
  maybe: number
  notGoing: number
  noAnswer: number
  missing: number
  myStatus: RsvpStatus | null
}


const DAY = 86_400_000
const HOUR = 3_600_000

const newInviteCode = () => crypto.randomUUID().slice(0, 6).toUpperCase()


export function createDemoApi(store: DemoStore = getDemoStore()) {
  const now = () => store.now()

  // ---------- helpers on a state snapshot ----------

  function me(state: DemoState): string {
    if (!state.signedInAs) throw new DemoForbiddenError('Not signed in')
    return state.signedInAs
  }

  function myTeam(db: DemoDb, userId: string): DemoTeam | null {
    const membership = db.members.find((m) => m.user_id === userId)
    return membership ? (db.teams.find((t) => t.id === membership.team_id) ?? null) : null
  }

  function memberIds(db: DemoDb, teamId: string): string[] {
    return db.members.filter((m) => m.team_id === teamId && db.profiles[m.user_id]).map((m) => m.user_id)
  }

  function name(db: DemoDb, userId: string): string {
    return db.profiles[userId]?.display_name ?? db.openPlayers.find((p) => p.id === userId)?.display_name ?? 'Jogador'
  }

  function person(db: DemoDb, team: DemoTeam, userId: string, viewer: string): PersonVM {
    const n = name(db, userId)
    return {
      id: userId,
      name: n,
      initials: initials(n),
      position: toPosition(db.profiles[userId]?.position),
      isMe: userId === viewer,
      isCaptain: team.captain_id === userId,
      isGuest: false,
    }
  }

  function requireTeam(state: DemoState) {
    const userId = me(state)
    const team = myTeam(state.db, userId)
    if (!team) throw new DemoForbiddenError('no_team')
    return { userId, team, role: roleOf(team, userId), db: state.db }
  }

  function eventCard(db: DemoDb, team: DemoTeam, e: DemoEvent, viewer: string): EventCardVM {
    const venue = db.venues.find((v) => v.id === e.venue_id)
    const members = memberIds(db, team.id)
    const rsvps = db.rsvps.filter((r) => r.event_id === e.id && members.includes(r.user_id))
    const guests = db.guests.filter((g) => g.event_id === e.id).length
    const count = (s: RsvpStatus) => rsvps.filter((r) => r.status === s).length
    const going = count('going') + guests
    return {
      id: e.id,
      kind: e.kind,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      rsvpDeadline: e.rsvp_deadline,
      repeats: e.repeats,
      venueName: venue?.name ?? '',
      venueArea: venue?.area ?? '',
      surface: venue?.surface ?? '',
      costCents: e.cost_cents,
      costPerPlayerCents: e.min_players ? Math.round(e.cost_cents / e.min_players) : 0,
      minPlayers: e.min_players,
      going,
      maybe: count('maybe'),
      notGoing: count('not_going'),
      noAnswer: members.length - rsvps.length,
      missing: Math.max(0, e.min_players - going),
      myStatus: db.rsvps.find((r) => r.event_id === e.id && r.user_id === viewer)?.status ?? null,
    }
  }

  function upcomingEvents(db: DemoDb, teamId: string): DemoEvent[] {
    const t = now().getTime()
    return db.events
      .filter((e) => e.team_id === teamId && new Date(e.ends_at).getTime() > t)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  }

  /** Weekly games made together. Data saved before series had ids falls back on the text they share. */
  const seriesOf = (e: DemoEvent) => (e.series_id !== undefined ? e.series_id : e.repeats ? `${e.kind}:${e.repeats}` : null)

  function gameVM(db: DemoDb, team: DemoTeam, e: DemoEvent, viewer: string): GameVM {
    const venue = db.venues.find((v) => v.id === e.venue_id)
    const isStaff = roleOf(team, viewer).isStaff
    const members = memberIds(db, team.id)
    return {
      id: e.id,
      kind: e.kind,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      deadline: e.rsvp_deadline,
      deadlineHours: e.deadline_hours ?? Math.round((new Date(e.starts_at).getTime() - new Date(e.rsvp_deadline).getTime()) / HOUR),
      repeats: !!e.repeats,
      cancelled: !!e.cancelled,
      venue: { id: e.venue_id, name: venue?.name ?? '', address: venue?.address ?? venue?.area ?? '', pin: venue?.pin ?? null },
      costCents: e.cost_cents,
      minPlayers: e.min_players,
      paymentId: db.expenses.find((x) => x.event_id === e.id)?.id ?? null,
      players: members
        .map((id) => {
          const p = person(db, team, id, viewer)
          const answer = db.rsvps.find((r) => r.event_id === e.id && r.user_id === id)
          return { id, name: p.name, initials: p.initials, position: p.position, isMe: p.isMe, isCaptain: p.isCaptain, status: answer?.status ?? null, late: answer?.late ?? false }
        })
        .sort(byMeCaptainName),
      guests: db.guests
        .filter((g) => g.event_id === e.id)
        .map((g) => ({
          id: g.id,
          name: g.name,
          initials: initials(g.name),
          playerId: g.user_id,
          addedBy: members.includes(g.added_by) ? { id: g.added_by, name: name(db, g.added_by), isMe: g.added_by === viewer } : null,
          canRemove: isStaff || g.added_by === viewer,
        })),
      invites: db.invites
        .filter((i) => i.event_id === e.id)
        .flatMap((i) => {
          const p = db.openPlayers.find((o) => o.id === i.invited_user_id)
          return p ? [{ id: p.id, name: p.display_name, initials: initials(p.display_name), position: p.position, status: i.status }] : []
        }),
    }
  }

  /** A game that can still be answered or changed. */
  function comingEvent(db: DemoDb, teamId: string, eventId: string): DemoEvent {
    const e = findEvent(db, teamId, eventId)
    if (new Date(e.starts_at).getTime() <= now().getTime()) throw new DemoForbiddenError('game_started')
    return e
  }

  /** Checks what was typed, and works out the game's times on the given day (plus some weeks). */
  function schedule(input: GameInput, addDays = 0, current?: DemoEvent) {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.date)
    const hour = /^([01]\d|2[0-3]):([0-5]\d)/.exec(input.time)
    const starts = day && hour ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]) + addDays, Number(hour[1]), Number(hour[2])) : null
    if (!starts || starts.getTime() <= now().getTime() || starts.getTime() > now().getTime() + 366 * DAY) throw new DemoForbiddenError('bad_date')
    if (input.venue.trim().length < 2 || input.costCents < 0 || input.minPlayers < 2 || input.minPlayers > 30) throw new DemoForbiddenError('not_allowed')
    const closes = starts.getTime() - input.deadlineHours * HOUR
    // Same rule as the database: too late for that deadline means until the start, or as it was.
    const deadline = closes > now().getTime() ? closes : Math.min(starts.getTime(), current ? new Date(current.rsvp_deadline).getTime() : Infinity)
    return {
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + input.durationMinutes * 60_000).toISOString(),
      rsvp_deadline: new Date(deadline).toISOString(),
      deadline_hours: input.deadlineHours,
      min_players: input.minPlayers,
      cost_cents: Math.round(input.costCents),
    }
  }

  function saveVenue(db: DemoDb, teamId: string, input: GameInput): string {
    const known = db.venues.find((v) => v.team_id === teamId && v.name.toLowerCase() === input.venue.trim().toLowerCase())
    if (known) {
      known.address = input.address.trim()
      return known.id
    }
    const id = `venue-${crypto.randomUUID()}`
    db.venues.push({ id, team_id: teamId, name: input.venue.trim(), area: '', surface: '', address: input.address.trim() })
    return id
  }

  function findEvent(db: DemoDb, teamId: string, eventId: string): DemoEvent {
    const e = db.events.find((x) => x.id === eventId && x.team_id === teamId)
    if (!e) throw new DemoForbiddenError('game_not_found')
    return e
  }

  const goingTo = (db: DemoDb, eventId: string) => db.rsvps.filter((r) => r.event_id === eventId && r.status === 'going').length + db.guests.filter((g) => g.event_id === eventId).length

  /** Accepts invites that have been pending for a couple of seconds, as if the players said yes. */
  function acceptDueInvites(state: DemoState): boolean {
    const t = now().getTime()
    let changed = false
    for (const inv of state.db.invites) {
      if (inv.status !== 'pending' || t - new Date(inv.created_at).getTime() < 2500) continue
      const player = state.db.openPlayers.find((p) => p.id === inv.invited_user_id)
      const game = state.db.events.find((e) => e.id === inv.event_id)
      if (!player || !game) continue
      changed = true
      // The first ones to accept get the places that are left.
      if (goingTo(state.db, game.id) >= game.min_players) {
        inv.status = 'full'
        continue
      }
      inv.status = 'accepted'
      state.db.guests.push({
        id: `g-${inv.id}`,
        event_id: inv.event_id,
        name: player.display_name,
        position: player.position,
        user_id: player.id,
        added_by: state.signedInAs ?? '',
      })
    }
    return changed
  }

  /** Reads after letting pending demo invites "answer". */
  function read(): DemoState {
    const state = store.read()
    if (state.db.invites.some((i) => i.status === 'pending')) {
      if (acceptDueInvites(state)) store.write(() => undefined)
    }
    return store.read()
  }

  const ratingsVisible = (role: Role) => role.isStaff

  function teamAverage(db: DemoDb, teamId: string): number {
    const scores = db.ratings.filter((r) => r.team_id === teamId).map((r) => r.score)
    return scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 5
  }

  const wait = () => Promise.resolve()

  // ---------- reads ----------

  async function getGames(): Promise<GamesVM> {
    await wait()
    const { userId, team, role, db } = requireTeam(read())
    return {
      team: { id: team.id, name: team.name },
      role,
      games: upcomingEvents(db, team.id).map((e) => gameVM(db, team, e, userId)),
      venues: db.venues.filter((v) => v.team_id === team.id).map((v) => ({ name: v.name, address: v.address ?? v.area })),
    }
  }

  async function getGame(gameId: string): Promise<GameDetailVM> {
    await wait()
    const { userId, team, role, db } = requireTeam(read())
    return { team: { id: team.id, name: team.name }, role, game: gameVM(db, team, findEvent(db, team.id, gameId), userId) }
  }

  async function getEvent(eventId: string) {
    await wait()
    const state = read()
    const { userId, team, role, db } = requireTeam(state)
    const e = findEvent(db, team.id, eventId)
    const members = memberIds(db, team.id)
    const statusOf = (id: string) => db.rsvps.find((r) => r.event_id === e.id && r.user_id === id)?.status ?? null
    const group = (s: RsvpStatus | null) =>
      members
        .filter((id) => statusOf(id) === s)
        .map((id) => person(db, team, id, userId))
        .sort((a, b) => Number(b.isMe) - Number(a.isMe) || Number(b.isCaptain) - Number(a.isCaptain))
    const guests: PersonVM[] = db.guests
      .filter((g) => g.event_id === e.id)
      .map((g) => ({ id: g.id, name: g.name, initials: initials(g.name), position: g.position, isMe: false, isCaptain: false, isGuest: true }))
    const lineup = db.lineups.find((l) => l.event_id === e.id)
    const label = (key: string) => (key.startsWith('g:') ? (db.guests.find((g) => g.id === key.slice(2))?.name ?? 'Convidado') : name(db, key.slice(2)))
    return {
      team: { name: team.name },
      role,
      card: eventCard(db, team, e, userId),
      going: [...group('going'), ...guests],
      maybe: group('maybe'),
      notGoing: group('not_going'),
      noAnswer: group(null),
      reminded: db.reminders.includes(`event:${e.id}`),
      lineup: lineup
        ? {
            bibs: lineup.bibs.map(label),
            noBibs: lineup.no_bibs.map(label),
            mySide: lineup.bibs.includes(`u:${userId}`) ? ('bibs' as const) : lineup.no_bibs.includes(`u:${userId}`) ? ('noBibs' as const) : null,
          }
        : null,
      isPast: new Date(e.ends_at).getTime() < now().getTime(),
    }
  }

  /** A game that needs players, at a pitch that's on the map. */
  function gameToFill(db: DemoDb, teamId: string, gameId: string): DemoEvent {
    const e = comingEvent(db, teamId, gameId)
    if (e.cancelled) throw new DemoForbiddenError('game_cancelled')
    if (goingTo(db, e.id) >= e.min_players) throw new DemoForbiddenError('game_complete')
    if (!db.venues.find((v) => v.id === e.venue_id)?.pin) throw new DemoForbiddenError('pitch_not_marked')
    return e
  }

  /** Whoever was invited isn't found again, unless the game filled up before they answered. */
  const openTo = (db: DemoDb, gameId: string) => db.openPlayers.filter((p) => !db.invites.some((i) => i.event_id === gameId && i.invited_user_id === p.id && i.status !== 'full'))

  async function findPlayers(gameId: string): Promise<FoundPlayerVM[]> {
    await wait()
    const { team, db } = requireTeam(read())
    const e = gameToFill(db, team.id, gameId)
    return openTo(db, e.id)
      .map((p) => ({
        id: p.id,
        name: p.display_name,
        initials: initials(p.display_name),
        position: p.position,
        games: p.games ?? 0,
        upToKm: (p.distance_km < 2 ? 2 : p.distance_km < 5 ? 5 : 10) as Band,
      }))
      .sort((a, b) => a.upToKm - b.upToKm || b.games - a.games)
  }

  async function getBalance(eventId: string, seed: number) {
    await wait()
    const state = read()
    const { team, role, db, userId } = requireTeam(state)
    if (!role.isStaff) throw new DemoForbiddenError('Only the captain or admin can balance sides')
    const e = findEvent(db, team.id, eventId)
    const avg = teamAverage(db, team.id)
    const scoreOf = (id: string) => db.ratings.find((r) => r.team_id === team.id && r.user_id === id)?.score ?? avg
    const goingMembers = memberIds(db, team.id).filter((id) => db.rsvps.some((r) => r.event_id === e.id && r.user_id === id && r.status === 'going'))
    const guests = db.guests.filter((g) => g.event_id === e.id)
    type Row = { key: string; name: string; position: Position | null; score: number; isGuest: boolean; isCaptain: boolean; isMe: boolean }
    const rows: Row[] = [
      ...goingMembers.map((id) => ({ key: `u:${id}`, name: name(db, id), position: toPosition(db.profiles[id]?.position), score: scoreOf(id), isGuest: false, isCaptain: team.captain_id === id, isMe: id === userId })),
      ...guests.map((g) => ({ key: `g:${g.id}`, name: g.name, position: g.position, score: avg, isGuest: true, isCaptain: false, isMe: false })),
    ]
    const result = balanceSides(rows.map((r) => ({ key: r.key, score: r.score, isGoalkeeper: r.position === 'gk' })), seed)
    const byKey = new Map(rows.map((r) => [r.key, r]))
    const side = (keys: string[]) => keys.map((k) => byKey.get(k)!).sort((a, b) => b.score - a.score)
    const lineup = db.lineups.find((l) => l.event_id === e.id)
    return {
      card: eventCard(db, team, e, userId),
      guestCount: guests.length,
      bibs: side(result.bibs),
      noBibs: side(result.noBibs),
      totalBibs: result.totalBibs,
      totalNoBibs: result.totalNoBibs,
      confirmed: !!lineup && lineup.bibs.join() === result.bibs.join() && lineup.no_bibs.join() === result.noBibs.join(),
      keys: result,
    }
  }

  /** What an invite link shows before joining. The team isn't found if it was made in another browser. */
  async function getInvite(code: string): Promise<InviteVM> {
    await wait()
    const state = read()
    const userId = me(state)
    const { db } = state
    const team = db.teams.find((t) => inviteCodeOf(t) === normaliseCode(code))
    if (!team) return { found: false }
    const mine = myTeam(db, userId)
    const game = upcomingEvents(db, team.id).find((e) => e.kind === 'game' && e.repeats && !e.cancelled)
    const members = db.members.filter((m) => m.team_id === team.id).length
    return {
      found: true,
      team: { name: team.name, city: team.city, max: team.max_members },
      invitedBy: name(db, team.admin_id),
      gameTime: game?.starts_at ?? null,
      members,
      full: members >= team.max_members,
      alreadyIn: mine?.id === team.id,
      otherTeam: mine && mine.id !== team.id ? mine.name : null,
    }
  }

  async function getMyTeams() {
    await wait()
    const state = read()
    const userId = me(state)
    const team = myTeam(state.db, userId)
    return team ? [{ id: team.id, name: team.name, role: roleOf(team, userId) }] : []
  }

  async function getTeam(): Promise<TeamVM> {
    await wait()
    const state = read()
    const { userId, team, role, db } = requireTeam(state)
    const ids = memberIds(db, team.id)
    const showScores = ratingsVisible(role)
    const members = ids
      .map((id) => ({
        ...person(db, team, id, userId),
        isAdmin: team.admin_id === id,
        // Members never receive scores: the field isn't filled in for them at all.
        score: showScores ? (db.ratings.find((r) => r.team_id === team.id && r.user_id === id)?.score ?? null) : undefined,
      }))
      .sort(byMeThenName)
    const game = upcomingEvents(db, team.id).find((e) => e.kind === 'game' && e.repeats && !e.cancelled)
    return {
      team: { id: team.id, name: team.name, city: team.city, createdAt: team.created_at, max: team.max_members, gameTime: game ? game.starts_at : null },
      role,
      members,
      canSeeScores: showScores,
      canEditScores: role.isCaptain,
      inviteCode: inviteCodeOf(team),
      // The sample team's code is fixed, so its link works in any browser.
      canRenewInvite: role.isAdmin && team.id !== DEMO_TEAM_ID,
      // Demo only: a team made here has no real people to accept its link, so the admin can pretend some did.
      canSimulateJoins: role.isAdmin && team.id !== DEMO_TEAM_ID && !db.members.some((m) => m.user_id.startsWith(`${team.id}-p`)),
    }
  }

  function pollVM(db: DemoDb, team: DemoTeam, poll: DemoPoll, viewer: string): PollVM {
    const votes = new Map(db.pollVotes.filter((v) => v.poll_id === poll.id).map((v) => [v.user_id, v.option_id]))
    return {
      id: poll.id,
      question: poll.question,
      author: {
        name: name(db, poll.created_by),
        isMe: poll.created_by === viewer,
        role: team.captain_id === poll.created_by ? 'captain' : team.admin_id === poll.created_by ? 'admin' : null,
      },
      closesAt: poll.closes_at,
      remindedAt: poll.reminded_at ?? null,
      options: db.pollOptions.filter((o) => o.poll_id === poll.id).sort((x, y) => x.position - y.position).map(({ id, label }) => ({ id, label })),
      voters: memberIds(db, team.id)
        .map((id) => ({ id, name: name(db, id), initials: initials(name(db, id)), isMe: id === viewer, optionId: votes.get(id) ?? null }))
        .sort(byMeName),
    }
  }

  function findPoll(db: DemoDb, teamId: string, pollId: string): DemoPoll {
    const poll = db.polls.find((p) => p.id === pollId && p.team_id === teamId)
    if (!poll) throw new DemoForbiddenError('poll_not_found')
    return poll
  }

  function openPoll(db: DemoDb, teamId: string, pollId: string): DemoPoll {
    const poll = findPoll(db, teamId, pollId)
    if (new Date(poll.closes_at).getTime() <= now().getTime()) throw new DemoForbiddenError('poll_closed')
    return poll
  }

  async function getPolls(): Promise<PollsVM> {
    await wait()
    const { userId, team, role, db } = requireTeam(read())
    const at = now().getTime()
    return {
      team: { id: team.id, name: team.name },
      role,
      polls: db.polls
        .filter((p) => p.team_id === team.id && new Date(p.closes_at).getTime() > at - SHOW_CLOSED_MS)
        .map((p) => pollVM(db, team, p, userId))
        .sort(byClosing(at)),
    }
  }

  async function getPoll(pollId: string): Promise<PollDetailVM> {
    await wait()
    const { userId, team, role, db } = requireTeam(read())
    return { team: { id: team.id, name: team.name }, role, poll: pollVM(db, team, findPoll(db, team.id, pollId), userId) }
  }

  /** Data saved before M5 has a row for each guest instead of counting them, and none for whoever paid. */
  function paymentVM(db: DemoDb, team: DemoTeam, x: DemoExpense, viewer: string): PaymentVM {
    const members = memberIds(db, team.id)
    const e = findEvent(db, team.id, x.event_id)
    return {
      id: x.id,
      game: { id: e.id, kind: e.kind, startsAt: e.starts_at, venue: db.venues.find((v) => v.id === e.venue_id)?.name ?? '' },
      totalCents: x.total_cents,
      payer: { id: x.paid_by, name: name(db, x.paid_by), isMe: x.paid_by === viewer, inTeam: members.includes(x.paid_by) },
      recordedByMe: (x.created_by ?? x.paid_by) === viewer,
      remindedAt: x.reminded_at ?? null,
      shares: db.shares
        .filter((s) => s.expense_id === x.id)
        .map((s) => {
          const shown = s.user_id ? name(db, s.user_id) : (db.guests.find((g) => g.id === s.guest_id)?.name ?? 'Convidado')
          return {
            id: s.id,
            userId: s.user_id,
            name: shown,
            initials: initials(shown),
            isMe: s.user_id === viewer,
            isPayer: s.user_id === x.paid_by,
            inTeam: !s.user_id || members.includes(s.user_id),
            found: db.guests.some((g) => g.event_id === e.id && g.user_id !== null && g.user_id === s.user_id),
            plays: s.plays ?? true,
            guests: s.guests ?? 0,
            amountCents: s.amount_cents,
            status: s.status,
          }
        })
        .sort(byMeShare),
    }
  }

  function findExpense(db: DemoDb, teamId: string, paymentId: string): DemoExpense {
    const x = db.expenses.find((e) => e.id === paymentId && e.team_id === teamId)
    if (!x) throw new DemoForbiddenError('expense_not_found')
    return x
  }

  async function getPayments(): Promise<PaymentsVM> {
    await wait()
    const { userId, team, role, db } = requireTeam(read())
    const t = now().getTime()
    return {
      team: { id: team.id, name: team.name },
      role,
      payments: db.expenses.filter((x) => x.team_id === team.id).map((x) => paymentVM(db, team, x, userId)).sort(latestGameFirst),
      unpaid: db.events
        .filter((e) => {
          const starts = new Date(e.starts_at).getTime()
          return e.team_id === team.id && !e.cancelled && starts <= t && starts > t - UNPAID_FOR_MS && !db.expenses.some((x) => x.event_id === e.id)
        })
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
        .map((e) => ({ id: e.id, kind: e.kind, startsAt: e.starts_at, venue: db.venues.find((v) => v.id === e.venue_id)?.name ?? '', costCents: e.cost_cents })),
    }
  }

  async function getPayment(paymentId: string): Promise<PaymentDetailVM> {
    await wait()
    const { userId, team, role, db } = requireTeam(read())
    return { team: { id: team.id, name: team.name }, role, payment: paymentVM(db, team, findExpense(db, team.id, paymentId), userId) }
  }

  /** The €10/month plan. Only a preview of a later version. */
  async function getPlan() {
    await wait()
    const { team, role, db } = requireTeam(read())
    const memberCount = memberIds(db, team.id).length
    return {
      isAdmin: role.isAdmin,
      trialDaysLeft: Math.max(0, Math.ceil((new Date(team.trial_ends_at).getTime() - now().getTime()) / DAY)),
      trialEndsAt: team.trial_ends_at,
      active: team.plan_active,
      memberCount,
      perMemberCents: Math.round(1000 / memberCount),
    }
  }

  async function getProfileExtras() {
    await wait()
    const state = read()
    const userId = me(state)
    const { db } = state
    const team = myTeam(db, userId)
    const prefs = db.prefs.find((p) => p.user_id === userId)
    const role = team ? roleOf(team, userId) : null
    return {
      prefs: prefs ?? null,
      teams: team && role ? [{ id: team.id, name: team.name, role: [role.isAdmin && 'Admin', role.isCaptain && 'Capitão'].filter(Boolean).join(' · ') || 'Membro' }] : [],
      stats: { games: prefs?.past_games ?? 0, attendancePct: prefs?.attendance_pct ?? null, teams: team ? 1 : 0 },
    }
  }

  // ---------- writes ----------

  async function setRsvp(eventId: string, status: RsvpStatus | null): Promise<Answer> {
    await wait()
    return store.write((state) => {
      const { userId, team, db } = requireTeam(state)
      const e = comingEvent(db, team.id, eventId)
      if (e.cancelled) throw new DemoForbiddenError('game_cancelled')
      const late = now().getTime() > new Date(e.rsvp_deadline).getTime()
      db.rsvps = db.rsvps.filter((r) => !(r.event_id === eventId && r.user_id === userId))
      if (status) db.rsvps.push({ event_id: eventId, user_id: userId, status, updated_at: now().toISOString(), late })
      return { status, late }
    })
  }

  function requireStaff(state: DemoState) {
    const found = requireTeam(state)
    if (!found.role.isStaff) throw new DemoForbiddenError('not_staff')
    return found
  }

  /** A weekly game gets the next 4 weeks, like in the real app. */
  async function createGame(kind: GameKind, input: GameInput, weekly: boolean): Promise<string> {
    await wait()
    return store.write((state) => {
      const { team, db } = requireStaff(state)
      const id = `e-${crypto.randomUUID()}`
      const weeks = Array.from({ length: weekly ? 4 : 1 }, (_, week) => schedule(input, week * 7))
      const venue_id = saveVenue(db, team.id, input)
      weeks.forEach((times, week) =>
        db.events.push({ id: week ? `${id}-${week}` : id, team_id: team.id, kind, venue_id, ...times, repeats: weekly ? everyWeekday(times.starts_at) : '', series_id: weekly ? id : null }),
      )
      return id
    })
  }

  async function updateGame(gameId: string, input: GameInput, scope: 'one' | 'next') {
    await wait()
    store.write((state) => {
      const { team, db } = requireStaff(state)
      const e = comingEvent(db, team.id, gameId)
      if (e.cancelled) throw new DemoForbiddenError('game_cancelled')
      const series = seriesOf(e)
      const all = scope === 'next' && series ? laterInSeries(db, e) : [e]
      const from = new Date(e.starts_at).getTime()
      const changes = all.map((x) => schedule(input, Math.round((new Date(x.starts_at).getTime() - from) / DAY), x))
      const venue_id = saveVenue(db, team.id, input)
      const newSeries = `s-${crypto.randomUUID()}`
      all.forEach((x, i) => {
        Object.assign(x, changes[i], { venue_id })
        if (scope === 'next' && series) Object.assign(x, { series_id: newSeries, repeats: everyWeekday(x.starts_at) })
        for (const r of db.rsvps) if (r.event_id === x.id && r.updated_at <= x.rsvp_deadline) r.late = false
      })
    })
  }

  /** This game and the later ones of the same weekly series. */
  function laterInSeries(db: DemoDb, e: DemoEvent): DemoEvent[] {
    return db.events.filter((x) => x.team_id === e.team_id && seriesOf(x) === seriesOf(e) && x.starts_at >= e.starts_at)
  }

  async function setCancelled(gameId: string, cancelled: boolean) {
    await wait()
    store.write((state) => {
      const { team, db } = requireStaff(state)
      comingEvent(db, team.id, gameId).cancelled = cancelled
    })
  }

  async function stopRepeating(gameId: string) {
    await wait()
    store.write((state) => {
      const { team, db } = requireStaff(state)
      const e = comingEvent(db, team.id, gameId)
      const later = new Set(laterInSeries(db, e).filter((x) => x.id !== e.id).map((x) => x.id))
      const series = seriesOf(e)
      db.events = db.events.filter((x) => !later.has(x.id))
      for (const x of db.events) if (series && x.team_id === e.team_id && seriesOf(x) === series) Object.assign(x, { series_id: null, repeats: '' })
    })
  }

  async function addGuest(gameId: string, guestName: string): Promise<string> {
    await wait()
    return store.write((state) => {
      const { userId, team, db } = requireTeam(state)
      const e = comingEvent(db, team.id, gameId)
      if (e.cancelled) throw new DemoForbiddenError('game_cancelled')
      const trimmed = guestName.trim()
      if (trimmed.length < 2 || trimmed.length > 40) throw new DemoForbiddenError('not_allowed')
      if (db.guests.filter((g) => g.event_id === e.id).length >= 20) throw new DemoForbiddenError('too_many_guests')
      const id = `g-${crypto.randomUUID()}`
      db.guests.push({ id, event_id: e.id, name: trimmed, position: null, user_id: null, added_by: userId })
      return id
    })
  }

  async function removeGuest(guestId: string) {
    await wait()
    store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      const guest = db.guests.find((g) => g.id === guestId)
      if (!guest) return
      comingEvent(db, team.id, guest.event_id)
      if (!role.isStaff && guest.added_by !== userId) throw new DemoForbiddenError('not_your_guest')
      db.guests = db.guests.filter((g) => g.id !== guestId)
      const invite = db.invites.find((i) => i.event_id === guest.event_id && i.invited_user_id === guest.user_id)
      if (invite) invite.status = 'removed'
    })
  }

  async function remindGame(eventId: string) {
    await wait()
    store.write((state) => {
      const key = `event:${eventId}`
      if (!state.db.reminders.includes(key)) state.db.reminders.push(key)
    })
  }

  async function invitePlayers(eventId: string, playerIds: string[]): Promise<number> {
    await wait()
    const invited = store.write((state) => {
      const { team, db } = requireTeam(state)
      const e = gameToFill(db, team.id, eventId)
      const chosen = openTo(db, e.id).filter((p) => playerIds.includes(p.id))
      if (chosen.length === 0) throw new DemoForbiddenError('player_unavailable')
      db.invites = db.invites.filter((i) => i.event_id !== e.id || !chosen.some((p) => p.id === i.invited_user_id))
      chosen.forEach((p, i) =>
        // Staggered, so the answers come in one by one.
        db.invites.push({ id: `${e.id}-${p.id}-${crypto.randomUUID().slice(0, 4)}`, event_id: e.id, invited_user_id: p.id, status: 'pending', created_at: new Date(now().getTime() + i * 1200).toISOString() }),
      )
      return chosen.length
    })
    // Nudge the screens when the "answers" are due.
    const last = invited * 1200 + 2600
    for (let t = 2600; t <= last; t += 1200) setTimeout(() => (acceptDueInvites(store.read()) ? store.write(() => undefined) : undefined), t)
    return invited
  }

  async function markPitch(venueId: string, pin: Point) {
    await wait()
    store.write((state) => {
      const { team, role, db } = requireTeam(state)
      const venue = db.venues.find((v) => v.id === venueId && v.team_id === team.id)
      if (!role.isStaff || !venue) throw new DemoForbiddenError('not_staff')
      venue.pin = pin
    })
  }

  async function confirmLineup(eventId: string, bibs: string[], noBibs: string[]) {
    await wait()
    store.write((state) => {
      const { team, role, db } = requireTeam(state)
      if (!role.isStaff) throw new DemoForbiddenError('Only the captain or admin can confirm sides')
      findEvent(db, team.id, eventId)
      db.lineups = db.lineups.filter((l) => l.event_id !== eventId)
      db.lineups.push({ event_id: eventId, bibs, no_bibs: noBibs, confirmed_at: now().toISOString() })
    })
  }

  async function setRating(memberId: string, score: number) {
    await wait()
    store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      if (!role.isCaptain) throw new DemoForbiddenError('Only the captain sets scores')
      if (!memberIds(db, team.id).includes(memberId)) throw new DemoForbiddenError('Not a member')
      const value = Math.min(10, Math.max(1, Math.round(score)))
      const existing = db.ratings.find((r) => r.team_id === team.id && r.user_id === memberId)
      if (existing) Object.assign(existing, { score: value, rated_by: userId, updated_at: now().toISOString() })
      else db.ratings.push({ team_id: team.id, user_id: memberId, score: value, rated_by: userId, updated_at: now().toISOString() })
    })
  }

  async function makeCaptain(memberId: string) {
    await wait()
    store.write((state) => {
      const { team, role, db } = requireTeam(state)
      if (!role.isAdmin) throw new DemoForbiddenError('Only the admin changes the captain')
      if (!memberIds(db, team.id).includes(memberId)) throw new DemoForbiddenError('Not a member')
      team.captain_id = memberId
    })
  }

  async function makeAdmin(memberId: string) {
    await wait()
    store.write((state) => {
      const { team, role, db, userId } = requireTeam(state)
      if (!role.isAdmin) throw new DemoForbiddenError('Only the admin hands over admin')
      if (!memberIds(db, team.id).includes(memberId) || memberId === userId) throw new DemoForbiddenError('Not another member')
      team.admin_id = memberId
    })
  }

  async function removeMember(memberId: string) {
    await wait()
    store.write((state) => {
      const { team, role, db, userId } = requireTeam(state)
      if (!role.isAdmin) throw new DemoForbiddenError('Only the admin removes members')
      if (memberId === userId || memberId === team.admin_id) throw new DemoForbiddenError('The admin stays')
      db.members = db.members.filter((m) => !(m.team_id === team.id && m.user_id === memberId))
      db.ratings = db.ratings.filter((r) => !(r.team_id === team.id && r.user_id === memberId))
      // There is always exactly one captain: the admin takes over if the captain leaves.
      if (team.captain_id === memberId) team.captain_id = team.admin_id
    })
  }

  async function votePoll(pollId: string, optionId: string | null): Promise<string | null> {
    await wait()
    store.write((state) => {
      const { userId, team, db } = requireTeam(state)
      openPoll(db, team.id, pollId)
      db.pollVotes = db.pollVotes.filter((v) => !(v.poll_id === pollId && v.user_id === userId))
      if (optionId) db.pollVotes.push({ poll_id: pollId, user_id: userId, option_id: optionId })
    })
    return optionId
  }

  async function createPoll(input: PollInput): Promise<string> {
    await wait()
    return store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      if (!role.isStaff) throw new DemoForbiddenError('not_staff')
      const id = `p-${crypto.randomUUID()}`
      db.polls.push({ id, team_id: team.id, created_by: userId, question: input.question, closes_at: new Date(now().getTime() + input.closesInDays * DAY).toISOString(), created_at: now().toISOString() })
      input.options.forEach((label, position) => db.pollOptions.push({ id: `${id}-${position}`, poll_id: id, label, position }))
      return id
    })
  }

  /** Nobody is really told in the demo. The answer is the real app's, for a team where everyone has notifications on. */
  async function remindPoll(pollId: string): Promise<Reminder> {
    await wait()
    return store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      if (!role.isStaff) throw new DemoForbiddenError('not_staff')
      const poll = openPoll(db, team.id, pollId)
      const people = pollVM(db, team, poll, userId).voters.filter((v) => !v.isMe && v.optionId === null).length
      if (people === 0) throw new DemoForbiddenError('nobody_to_remind')
      poll.reminded_at = now().toISOString()
      return { people, withoutPush: 0, sendsAt: poll.reminded_at }
    })
  }

  async function recordPayment(gameId: string, input: PaymentInput): Promise<string> {
    await wait()
    return store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      const e = findEvent(db, team.id, gameId)
      if (e.cancelled) throw new DemoForbiddenError('game_cancelled')
      if (new Date(e.starts_at).getTime() > now().getTime()) throw new DemoForbiddenError('game_not_started')
      if (db.expenses.some((x) => x.event_id === e.id)) throw new DemoForbiddenError('already_recorded')
      if (input.payerId !== userId && !role.isStaff) throw new DemoForbiddenError('not_staff')
      const members = memberIds(db, team.id)
      const { people, totalCents } = input
      const found = db.guests.filter((g) => g.event_id === e.id && g.user_id).map((g) => g.user_id)
      if (!members.includes(input.payerId) || !people.every((p) => members.includes(p.userId) || found.includes(p.userId))) throw new DemoForbiddenError('not_member')
      const places = people.map((p) => Number(p.plays) + p.guests)
      if (!people.length || places.some((n) => n < 1) || totalCents > 100_000 || totalCents < places.reduce((a, b) => a + b, 0)) throw new DemoForbiddenError('bad_expense')
      if (!people.some((p) => p.userId !== input.payerId)) throw new DemoForbiddenError('nobody_to_split')
      const id = `x-${crypto.randomUUID()}`
      const amounts = splitCents(totalCents, places)
      db.expenses.push({ id, team_id: team.id, event_id: e.id, description: 'Campo', total_cents: totalCents, paid_by: input.payerId, created_by: userId, created_at: now().toISOString() })
      people.forEach((p, i) =>
        db.shares.push({
          id: `s-${id}-${p.userId}`,
          expense_id: id,
          user_id: p.userId,
          guest_id: null,
          plays: p.plays,
          guests: p.guests,
          amount_cents: amounts[i]!,
          status: p.userId === input.payerId ? 'confirmed' : 'owed',
        }),
      )
      return id
    })
  }

  async function removePayment(paymentId: string) {
    await wait()
    store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      const x = findExpense(db, team.id, paymentId)
      if (!canRemove(paymentVM(db, team, x, userId), role)) throw new DemoForbiddenError('not_payer')
      db.expenses = db.expenses.filter((e) => e !== x)
      db.shares = db.shares.filter((s) => s.expense_id !== x.id)
    })
  }

  /** "Já paguei", or taking it back. */
  async function claimPayment(paymentId: string, paid: boolean): Promise<ShareStatus> {
    await wait()
    return store.write((state) => {
      const { userId, team, db } = requireTeam(state)
      const share = db.shares.find((s) => s.expense_id === findExpense(db, team.id, paymentId).id && s.user_id === userId)
      if (!share) throw new DemoForbiddenError('expense_not_found')
      if (share.status !== 'confirmed') Object.assign(share, { status: paid ? 'claimed_paid' : 'owed', claimed: paid })
      return share.status
    })
  }

  async function settleShare(shareId: string, action: SettleAction) {
    await wait()
    store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      const share = db.shares.find((s) => s.id === shareId)
      if (!share) throw new DemoForbiddenError('expense_not_found')
      const payment = paymentVM(db, team, findExpense(db, team.id, share.expense_id), userId)
      if (!canSettle(payment, role, payment.shares.find((s) => s.id === shareId)!)) throw new DemoForbiddenError('not_payer')
      if (action === 'received') share.status = 'confirmed'
      else if (action === 'undo') share.status = share.claimed ? 'claimed_paid' : 'owed'
      else if (share.status !== 'confirmed') Object.assign(share, { status: 'owed', claimed: false })
    })
  }

  /** "Lembrar": nothing is really sent. */
  async function remindPayment(paymentId: string): Promise<Reminder> {
    await wait()
    return store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      const x = findExpense(db, team.id, paymentId)
      const payment = paymentVM(db, team, x, userId)
      if (!canRemind(payment, role)) throw new DemoForbiddenError('not_payer')
      if (nextReminder({ remindedAt: x.reminded_at }, now().getTime())) throw new DemoForbiddenError('reminded_recently')
      const people = payment.shares.filter(canBeReminded).length
      if (people === 0) throw new DemoForbiddenError('nobody_owes')
      x.reminded_at = now().toISOString()
      return { people, withoutPush: 0, sendsAt: x.reminded_at }
    })
  }

  async function activatePlan() {
    await wait()
    store.write((state) => {
      const { team, role } = requireTeam(state)
      if (!role.isAdmin) throw new DemoForbiddenError('Only the admin activates the plan')
      team.plan_active = true
    })
  }

  async function getMatchSettings(): Promise<MatchSettingsVM | null> {
    await wait()
    const state = read()
    const userId = me(state)
    const p = state.db.prefs.find((x) => x.user_id === userId)
    if (!p) return null
    // New accounts start without days chosen: that means any day.
    const days = p.available_days.length > 0 ? p.available_days : [0, 1, 2, 3, 4, 5, 6]
    return { area: p.area_label, point: p.point ?? null, open: p.open_for_match, adult: p.adult ?? p.open_for_match, maxKm: p.max_distance_km, days }
  }

  function changePrefs(change: Partial<DemoPrefs>) {
    store.write((state) => {
      const userId = me(state)
      const prefs = state.db.prefs.find((p) => p.user_id === userId)
      if (prefs) Object.assign(prefs, change)
    })
  }

  async function saveMatchSettings({ open, maxKm, days, adult }: MatchSettingsInput) {
    const known = (await getMatchSettings())?.adult ?? false
    if (open && !known && !adult) throw new DemoForbiddenError('adults_only')
    changePrefs({ open_for_match: open, max_distance_km: maxKm, available_days: days, adult: known || adult })
  }

  async function saveMatchArea(area: string, point: Point) {
    await wait()
    changePrefs({ area_label: area, point })
  }

  /** A new team with its first weekly game. Whoever creates it is admin and captain, on a 15-day free trial. */
  async function createTeam(input: NewTeam) {
    await wait()
    return store.write((state) => {
      const userId = me(state)
      const { db } = state
      if (myTeam(db, userId)) throw new DemoForbiddenError('Already in a team')
      const teamName = input.name.trim()
      const { game } = input
      if (!game) throw new DemoForbiddenError('Invalid team')
      const venueName = game.venue.trim()
      const city = input.city.trim()
      const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(game.time)
      if (teamName.length < 2 || teamName.length > 40 || !city || !venueName || !clock || game.costCents < 0) throw new DemoForbiddenError('Invalid team')
      const id = `team-${crypto.randomUUID()}`
      const created = now()
      db.teams.push({
        id,
        name: teamName,
        city,
        admin_id: userId,
        captain_id: userId,
        max_members: 15,
        created_at: created.toISOString(),
        trial_ends_at: new Date(created.getTime() + 15 * DAY).toISOString(),
        plan_active: false,
        invite_code: newInviteCode(),
      })
      db.members.push({ team_id: id, user_id: userId, joined_at: created.toISOString() })
      const venueId = `${id}-venue`
      db.venues.push({ id: venueId, team_id: id, name: venueName, area: city, surface: '' })
      const first = nextWeekdayAt(created, (game.weekday + 1) % 7, Number(clock[1]), Number(clock[2]))
      for (let week = 0; week < 4; week++) {
        const startsAt = new Date(first)
        startsAt.setDate(startsAt.getDate() + week * 7)
        // Answers close the day before, or at the start when the first game is sooner than that.
        const dayBefore = startsAt.getTime() - DAY
        db.events.push({
          id: `${id}-e${week}`,
          team_id: id,
          kind: 'game',
          starts_at: startsAt.toISOString(),
          ends_at: new Date(startsAt.getTime() + 3_600_000).toISOString(),
          venue_id: venueId,
          min_players: 10,
          cost_cents: Math.round(game.costCents),
          rsvp_deadline: new Date(dayBefore > created.getTime() ? dayBefore : startsAt.getTime()).toISOString(),
          repeats: everyWeekday(startsAt),
          series_id: `${id}-series`,
          deadline_hours: 24,
        })
      }
      const prefs = db.prefs.find((p) => p.user_id === userId)
      if (prefs) prefs.area_label = city
      return id
    })
  }

  /** Accepts an invite link: joins as a plain member. */
  async function joinByCode(code: string) {
    await wait()
    return store.write((state) => {
      const userId = me(state)
      const { db } = state
      const team = db.teams.find((t) => inviteCodeOf(t) === normaliseCode(code))
      if (!team) throw new DemoForbiddenError('invite_not_found')
      if (myTeam(db, userId)) throw new DemoForbiddenError('Already in a team')
      if (!joinTeam(db, team.id, userId, now())) throw new DemoForbiddenError('team_full')
      return team.id
    })
  }

  /** Replaces the invite code, so the old link stops working. */
  async function renewInvite() {
    await wait()
    store.write((state) => {
      const { team, role } = requireTeam(state)
      if (!role.isAdmin || team.id === DEMO_TEAM_ID) throw new DemoForbiddenError('not_admin')
      team.invite_code = newInviteCode()
    })
  }

  /** The admin has to hand over first, unless nobody else is left: then the team goes too. */
  async function leaveTeam() {
    await wait()
    store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      const alone = db.members.filter((m) => m.team_id === team.id).length === 1
      if (role.isAdmin && !alone) throw new DemoForbiddenError('admin_must_hand_over')
      db.members = db.members.filter((m) => !(m.team_id === team.id && m.user_id === userId))
      db.ratings = db.ratings.filter((r) => !(r.team_id === team.id && r.user_id === userId))
      if (role.isAdmin) db.teams = db.teams.filter((t) => t.id !== team.id)
      else if (role.isCaptain) team.captain_id = team.admin_id
    })
  }

  /** Demo only: nine made-up players "accept" the new team's link, and most answer for the next game. */
  async function simulateJoins() {
    await wait()
    store.write((state) => {
      const { team, role, db } = requireTeam(state)
      if (!role.isAdmin || team.id === DEMO_TEAM_ID) throw new DemoForbiddenError('Only for a team made in the demo')
      const at = now().toISOString()
      const next = upcomingEvents(db, team.id)[0]
      JOINERS.forEach(([display_name, position, answer], i) => {
        const id = `${team.id}-p${i}`
        if (db.profiles[id] || !joinTeam(db, team.id, id, now())) return
        db.profiles[id] = { id, display_name, position, locale: 'pt-PT', email_alerts: true, created_at: at, updated_at: at }
        if (next && answer) db.rsvps.push({ event_id: next.id, user_id: id, status: answer, updated_at: at })
      })
    })
  }

  return {
    getGames,
    getGame,
    createGame,
    updateGame,
    setCancelled,
    stopRepeating,
    addGuest,
    removeGuest,
    getEvent,
    findPlayers,
    getBalance,
    getTeam,
    getPolls,
    getPoll,
    getPayments,
    getPayment,
    getPlan,
    getProfileExtras,
    setRsvp,
    remindGame,
    invitePlayers,
    confirmLineup,
    setRating,
    makeCaptain,
    makeAdmin,
    removeMember,
    votePoll,
    createPoll,
    remindPoll,
    recordPayment,
    removePayment,
    claimPayment,
    settleShare,
    remindPayment,
    activatePlan,
    getMatchSettings,
    saveMatchSettings,
    saveMatchArea,
    markPitch,
    getMyTeams,
    getInvite,
    createTeam,
    joinByCode,
    renewInvite,
    leaveTeam,
    simulateJoins,
    reset: () => store.reset(),
    subscribe: store.subscribe,
  }
}

export type DemoApi = ReturnType<typeof createDemoApi>

let instance: DemoApi | null = null
export function getDemoApi(): DemoApi {
  instance ??= createDemoApi()
  return instance
}
