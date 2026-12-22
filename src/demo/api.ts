import { byMeThenName, normaliseCode, RefusedError, roleOf, type InviteVM, type NewTeam, type Role, type TeamVM } from '@/data/teams'
import { euros, everyWeekday, initials, shortDate } from '@/lib/format'
import { toPosition } from '@/lib/positions'
import { balanceSides } from './balance'
import { DEMO_TEAM_ID, inviteCodeOf, JOINERS, joinTeam, nextWeekdayAt } from './seed'
import { getDemoStore, type DemoStore } from './store'
import type { DemoDb, DemoEvent, DemoState, DemoTeam, Position, RsvpStatus, ShareStatus } from './types'

// Demo build only: what each screen reads and does, worked out from the in-browser database.
// The same rules as the real app apply here, not just in the screens:
// - the captain edits player scores, the captain and admin read them, members never get them;
// - only the admin manages members and money, only staff (admin or captain) balance sides or create polls.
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
    return db.profiles[userId]?.display_name ?? 'Jogador'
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

  function findEvent(db: DemoDb, teamId: string, eventId: string): DemoEvent {
    const e = db.events.find((x) => x.id === eventId && x.team_id === teamId)
    if (!e) throw new DemoForbiddenError('Unknown event')
    return e
  }

  /** Accepts invites that have been pending for a couple of seconds, as if the players said yes. */
  function acceptDueInvites(state: DemoState): boolean {
    const t = now().getTime()
    let changed = false
    for (const inv of state.db.invites) {
      if (inv.status !== 'pending' || t - new Date(inv.created_at).getTime() < 2500) continue
      const player = state.db.openPlayers.find((p) => p.id === inv.invited_user_id)
      if (!player) continue
      inv.status = 'accepted'
      state.db.guests.push({
        id: `g-${inv.id}`,
        event_id: inv.event_id,
        name: player.display_name,
        position: player.position,
        user_id: player.id,
        added_by: state.signedInAs ?? '',
      })
      changed = true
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

  async function getHome() {
    await wait()
    const state = read()
    const userId = me(state)
    const { db } = state
    const team = myTeam(db, userId)
    if (!team) return { team: null } as const
    const role = roleOf(team, userId)
    const events = upcomingEvents(db, team.id)
    const nextGame = events.find((e) => e.kind === 'game')
    const polls = db.polls
      .filter((p) => p.team_id === team.id && new Date(p.closes_at).getTime() > now().getTime())
      .sort((a, b) => a.closes_at.localeCompare(b.closes_at))
      .map((p) => ({
        id: p.id,
        question: p.question,
        author: p.created_by === userId ? 'Tu' : name(db, p.created_by),
        votes: db.pollVotes.filter((v) => v.poll_id === p.id).length,
        closesAt: p.closes_at,
        iVoted: db.pollVotes.some((v) => v.poll_id === p.id && v.user_id === userId),
      }))
    const money = await getMoneySummary(state)
    return {
      team: { id: team.id, name: team.name },
      role,
      nextGame: nextGame ? eventCard(db, team, nextGame, userId) : null,
      upcoming: events.filter((e) => e.id !== nextGame?.id).slice(0, 3).map((e) => eventCard(db, team, e, userId)),
      polls,
      money,
    } as const
  }

  async function getMoneySummary(state: DemoState) {
    const { userId, team, role, db } = requireTeam(state)
    if (role.isAdmin) {
      const latest = db.expenses.filter((x) => x.team_id === team.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      const owed = latest ? db.shares.filter((s) => s.expense_id === latest.id && s.status !== 'confirmed').length : 0
      const event = latest ? db.events.find((e) => e.id === latest.event_id) : undefined
      return {
        kind: 'admin' as const,
        latestLabel: event ? `${latest!.description} ${shortDate(event.starts_at).toLowerCase()}` : null,
        owed,
        trialDaysLeft: Math.max(0, Math.ceil((new Date(team.trial_ends_at).getTime() - now().getTime()) / DAY)),
        planActive: team.plan_active,
      }
    }
    const mine = db.shares.filter((s) => s.user_id === userId && s.status !== 'confirmed')
    return { kind: 'member' as const, owedCents: mine.reduce((sum, s) => sum + s.amount_cents, 0), waiting: mine.filter((s) => s.status === 'claimed_paid').length }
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
      pendingInvites: db.invites.filter((i) => i.event_id === e.id && i.status === 'pending').length,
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

  async function getFindPlayers(eventId: string, radiusKm: number) {
    await wait()
    const state = read()
    const { team, db, userId } = requireTeam(state)
    const e = findEvent(db, team.id, eventId)
    const card = eventCard(db, team, e, userId)
    const inviteOf = (playerId: string) => db.invites.find((i) => i.event_id === e.id && i.invited_user_id === playerId)?.status ?? 'none'
    const players = db.openPlayers
      .filter((p) => p.distance_km <= radiusKm)
      .sort((a, b) => a.distance_km - b.distance_km)
      .map((p) => ({
        id: p.id,
        name: p.display_name,
        initials: initials(p.display_name),
        position: p.position,
        distanceKm: Math.max(1, Math.round(p.distance_km)),
        attendancePct: p.attendance_pct,
        invite: inviteOf(p.id) as 'none' | 'pending' | 'accepted',
      }))
    return { card, players, invitedTotal: db.invites.filter((i) => i.event_id === e.id).length, accepted: db.invites.filter((i) => i.event_id === e.id && i.status === 'accepted').length }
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
    const game = upcomingEvents(db, team.id).find((e) => e.kind === 'game')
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
    const game = db.events.find((e) => e.team_id === team.id && e.kind === 'game')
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

  async function getPoll(pollId: string) {
    await wait()
    const state = read()
    const { userId, team, role, db } = requireTeam(state)
    const poll = db.polls.find((p) => p.id === pollId && p.team_id === team.id)
    if (!poll) throw new DemoForbiddenError('Unknown poll')
    const votes = db.pollVotes.filter((v) => v.poll_id === poll.id)
    const options = db.pollOptions
      .filter((o) => o.poll_id === poll.id)
      .sort((a, b) => a.position - b.position)
      .map((o) => {
        const voters = votes.filter((v) => v.option_id === o.id).map((v) => v.user_id)
        return {
          id: o.id,
          label: o.label,
          count: voters.length,
          pct: votes.length ? Math.round((voters.length / votes.length) * 100) : 0,
          mine: voters.includes(userId),
          voters: voters.map((id) => ({ id, initials: id === userId ? 'Tu' : initials(name(db, id)), isMe: id === userId })).sort((a, b) => Number(b.isMe) - Number(a.isMe)),
        }
      })
    const authorRole = team.captain_id === poll.created_by ? 'capitão' : team.admin_id === poll.created_by ? 'admin' : null
    return {
      team: { name: team.name },
      role,
      id: poll.id,
      question: poll.question,
      author: poll.created_by === userId ? 'Tu' : name(db, poll.created_by),
      authorRole,
      closesAt: poll.closes_at,
      closed: new Date(poll.closes_at).getTime() <= now().getTime(),
      options,
      voted: votes.length,
      memberCount: memberIds(db, team.id).length,
      reminded: db.reminders.includes(`poll:${poll.id}`),
    }
  }

  async function getMoney() {
    await wait()
    const state = read()
    const { userId, team, role, db } = requireTeam(state)
    const memberCount = memberIds(db, team.id).length
    const planCents = 1000
    const plan = {
      trialDaysLeft: Math.max(0, Math.ceil((new Date(team.trial_ends_at).getTime() - now().getTime()) / DAY)),
      trialEndsAt: team.trial_ends_at,
      active: team.plan_active,
      memberCount,
      perMemberCents: Math.round(planCents / memberCount),
      planCents,
    }
    const expenseLabel = (eventId: string) => {
      const e = db.events.find((x) => x.id === eventId)
      return e ? shortDate(e.starts_at) : ''
    }
    const shareName = (s: { user_id: string | null; guest_id: string | null }) =>
      s.user_id ? name(db, s.user_id) : (db.guests.find((g) => g.id === s.guest_id)?.name ?? 'Convidado')

    if (role.isAdmin) {
      const expenses = db.expenses
        .filter((x) => x.team_id === team.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((x) => {
          const shares = db.shares.filter((s) => s.expense_id === x.id)
          const players = shares.length + (db.rsvps.some((r) => r.event_id === x.event_id && r.user_id === x.paid_by && r.status === 'going') ? 1 : 0)
          return {
            id: x.id,
            label: `${x.description} · ${expenseLabel(x.event_id)}`,
            totalCents: x.total_cents,
            players,
            perPlayerCents: shares[0]?.amount_cents ?? 0,
            paidCount: shares.filter((s) => s.status === 'confirmed').length,
            payers: shares.map((s) => ({ shareId: s.id, name: shareName(s), status: s.status })),
          }
        })
      const next = upcomingEvents(db, team.id).find((e) => e.kind === 'game' && e.cost_cents > 0 && !db.expenses.some((x) => x.event_id === e.id))
      const nextCard = next ? eventCard(db, team, next, userId) : null
      // Whoever paid the pitch doesn't owe themselves, so there must be someone else going.
      const others = nextCard ? nextCard.going - (nextCard.myStatus === 'going' ? 1 : 0) : 0
      return {
        kind: 'admin' as const,
        team: { name: team.name },
        plan,
        expenses,
        canRegister: nextCard ? { eventId: nextCard.id, label: shortDate(nextCard.startsAt), totalCents: next!.cost_cents, going: others > 0 ? nextCard.going : 0 } : null,
      }
    }

    const debts = db.shares
      .filter((s) => s.user_id === userId)
      .map((s) => {
        const x = db.expenses.find((e) => e.id === s.expense_id)!
        const count = db.shares.filter((o) => o.expense_id === x.id).length + 1
        return {
          shareId: s.id,
          label: `${x.description} · ${expenseLabel(x.event_id)}`,
          detail: `${euros(x.total_cents)} ÷ ${count} jogadores = ${euros(s.amount_cents)}`,
          amountCents: s.amount_cents,
          status: s.status,
        }
      })
    return {
      kind: 'member' as const,
      team: { name: team.name },
      plan,
      adminName: name(db, team.admin_id),
      debts,
      owedCents: debts.filter((d) => d.status !== 'confirmed').reduce((sum, d) => sum + d.amountCents, 0),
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

  async function setRsvp(eventId: string, status: RsvpStatus | null) {
    await wait()
    store.write((state) => {
      const { userId, team, db } = requireTeam(state)
      findEvent(db, team.id, eventId)
      db.rsvps = db.rsvps.filter((r) => !(r.event_id === eventId && r.user_id === userId))
      if (status) db.rsvps.push({ event_id: eventId, user_id: userId, status, updated_at: now().toISOString() })
    })
  }

  async function remind(kind: 'event' | 'poll', id: string) {
    await wait()
    store.write((state) => {
      const key = `${kind}:${id}`
      if (!state.db.reminders.includes(key)) state.db.reminders.push(key)
    })
  }

  async function invitePlayers(eventId: string, playerIds: string[]) {
    await wait()
    store.write((state) => {
      const { team, db } = requireTeam(state)
      findEvent(db, team.id, eventId)
      playerIds.forEach((pid, i) => {
        if (db.invites.some((x) => x.event_id === eventId && x.invited_user_id === pid)) return
        // Staggered, so the answers come in one by one.
        db.invites.push({ id: `${eventId}-${pid}`, event_id: eventId, invited_user_id: pid, status: 'pending', created_at: new Date(now().getTime() + i * 1200).toISOString() })
      })
    })
    // Nudge the screens when the "answers" are due.
    const last = playerIds.length * 1200 + 2600
    for (let t = 2600; t <= last; t += 1200) setTimeout(() => (acceptDueInvites(store.read()) ? store.write(() => undefined) : undefined), t)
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

  async function votePoll(pollId: string, optionId: string | null) {
    await wait()
    store.write((state) => {
      const { userId, team, db } = requireTeam(state)
      const poll = db.polls.find((p) => p.id === pollId && p.team_id === team.id)
      if (!poll || new Date(poll.closes_at).getTime() <= now().getTime()) throw new DemoForbiddenError('Poll closed')
      db.pollVotes = db.pollVotes.filter((v) => !(v.poll_id === pollId && v.user_id === userId))
      if (optionId) db.pollVotes.push({ poll_id: pollId, user_id: userId, option_id: optionId })
    })
  }

  async function createPoll(input: { question: string; options: string[]; closesInDays: number }) {
    await wait()
    return store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      if (!role.isStaff) throw new DemoForbiddenError('Only the captain or admin create polls')
      const id = `p-${crypto.randomUUID()}`
      db.polls.push({ id, team_id: team.id, created_by: userId, question: input.question.trim(), closes_at: new Date(now().getTime() + input.closesInDays * DAY).toISOString(), created_at: now().toISOString() })
      input.options
        .map((o) => o.trim())
        .filter(Boolean)
        .forEach((label, position) => db.pollOptions.push({ id: `${id}-${position}`, poll_id: id, label, position }))
      return id
    })
  }

  async function registerPitch(eventId: string) {
    await wait()
    store.write((state) => {
      const { userId, team, role, db } = requireTeam(state)
      if (!role.isAdmin) throw new DemoForbiddenError('Only the admin registers payments')
      const e = findEvent(db, team.id, eventId)
      if (db.expenses.some((x) => x.event_id === e.id)) return
      const goingMembers = memberIds(db, team.id).filter((id) => db.rsvps.some((r) => r.event_id === e.id && r.user_id === id && r.status === 'going'))
      const guests = db.guests.filter((g) => g.event_id === e.id)
      const players = goingMembers.length + guests.length
      if (players === 0) return
      const share = Math.round(e.cost_cents / players)
      const id = `x-${e.id}`
      db.expenses.push({ id, team_id: team.id, event_id: e.id, description: 'Campo', total_cents: e.cost_cents, paid_by: userId, created_at: now().toISOString() })
      goingMembers.filter((m) => m !== userId).forEach((m) => db.shares.push({ id: `s-${id}-${m}`, expense_id: id, user_id: m, guest_id: null, amount_cents: share, status: 'owed' }))
      guests.forEach((g) => db.shares.push({ id: `s-${id}-${g.id}`, expense_id: id, user_id: null, guest_id: g.id, amount_cents: share, status: 'owed' }))
    })
  }

  /** Admin: confirm a payment, or undo it. Member: "Já paguei", or undo it. */
  async function setShare(shareId: string, status: ShareStatus) {
    await wait()
    store.write((state) => {
      const { userId, role, db } = requireTeam(state)
      const share = db.shares.find((s) => s.id === shareId)
      if (!share) throw new DemoForbiddenError('Unknown share')
      const expense = db.expenses.find((x) => x.id === share.expense_id)!
      const isPayer = expense.paid_by === userId || role.isAdmin
      const isDebtor = share.user_id === userId
      if (status === 'confirmed' && !isPayer) throw new DemoForbiddenError('Only the payer confirms')
      if (status === 'claimed_paid' && !isDebtor) throw new DemoForbiddenError('Only the player claims')
      if (status === 'owed' && !isPayer && !(isDebtor && share.status === 'claimed_paid')) throw new DemoForbiddenError('Not allowed')
      share.status = status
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

  async function savePrefs(change: Partial<{ open_for_match: boolean; max_distance_km: 2 | 5 | 10; available_days: number[] }>) {
    await wait()
    store.write((state) => {
      const userId = me(state)
      const prefs = state.db.prefs.find((p) => p.user_id === userId)
      if (prefs) Object.assign(prefs, change)
    })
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
        // Answers close the day before, or an hour before when the first game is sooner than that.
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
          rsvp_deadline: new Date(dayBefore > created.getTime() ? dayBefore : startsAt.getTime() - 3_600_000).toISOString(),
          repeats: everyWeekday(startsAt),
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
        db.profiles[id] = { id, display_name, position, locale: 'pt-PT', created_at: at, updated_at: at }
        if (next && answer) db.rsvps.push({ event_id: next.id, user_id: id, status: answer, updated_at: at })
      })
    })
  }

  return {
    getHome,
    getEvent,
    getFindPlayers,
    getBalance,
    getTeam,
    getPoll,
    getMoney,
    getProfileExtras,
    setRsvp,
    remind,
    invitePlayers,
    confirmLineup,
    setRating,
    makeCaptain,
    makeAdmin,
    removeMember,
    votePoll,
    createPoll,
    registerPitch,
    setShare,
    activatePlan,
    savePrefs,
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
