import { initials } from '@/lib/format'
import { toPosition } from '@/lib/positions'
import { supabase } from '@/lib/supabase'
import { byMeCaptainName, type GameInput, type GamesApi, type GameVM, type PlayerVM, type RsvpStatus } from './games'
import { done, me, must, pickTeam, secondsSince } from './live'
import { GIVE_UP_AFTER_MS } from './outbox'
import { toMatch, type MatchVM } from './matches'
import type { InviteStatus } from './players'
import type { Side } from './sides'
import { RefusedError, roleOf } from './teams'
import { toTournamentDay, type TournamentDayVM } from './tournamentDays'

// Games from the real database.

const GAME = `id, team_id, kind, starts_at, ends_at, rsvp_deadline, deadline_hours, status, cost_cents, min_players, reminded_at, match_id, tournament_day,
  venues(id, name, address, lat, lon), event_series(active), rsvps(user_id, status, late), event_guests(id, name, added_by, user_id, created_at),
  player_invites(user_id, name, position, status, created_at), expenses(id), event_sides(user_id, guest_id, guest_name, side)` as const

const selectGames = () => supabase.from('events').select(GAME)
type GameRow = NonNullable<Awaited<ReturnType<typeof selectGames>>['data']>[number]

const selectMembers = (teamId: string) => supabase.from('team_members').select('user_id, profiles(display_name, position)').eq('team_id', teamId)
type MemberRow = NonNullable<Awaited<ReturnType<typeof selectMembers>>['data']>[number]

interface TeamRow {
  id: string
  name: string
  admin_id: string
  captain_id: string
}

function toGame(row: GameRow, members: MemberRow[], team: TeamRow, userId: string, match: MatchVM | null, tournament: TournamentDayVM | null): GameVM {
  const nameOf = new Map(members.map((m) => [m.user_id, m.profiles.display_name]))
  const answers = new Map(row.rsvps.map((r) => [r.user_id, r]))
  const player = (id: string, name: string, position: string | null): PlayerVM => ({
    id,
    name,
    initials: name ? initials(name) : '?',
    position: toPosition(position),
    isMe: id === userId,
    isCaptain: id === team.captain_id,
    status: (answers.get(id)?.status ?? null) as RsvpStatus | null,
    late: answers.get(id)?.late ?? false,
  })
  return {
    id: row.id,
    kind: row.kind as GameVM['kind'],
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    deadline: row.rsvp_deadline,
    deadlineHours: row.deadline_hours,
    repeats: row.event_series?.active ?? false,
    cancelled: row.status === 'cancelled',
    remindedAt: row.reminded_at,
    venue: {
      id: row.venues.id,
      name: row.venues.name,
      address: row.venues.address,
      pin: row.venues.lat === null || row.venues.lon === null ? null : { lat: row.venues.lat, lon: row.venues.lon },
    },
    costCents: row.cost_cents,
    minPlayers: row.min_players,
    paymentId: row.expenses[0]?.id ?? null,
    players: [
      ...members.map((m) => player(m.user_id, m.profiles.display_name, m.profiles.position)),
      // Someone who played and has since left the team still counts in that game.
      ...row.rsvps.filter((r) => r.status && !nameOf.has(r.user_id)).map((r) => player(r.user_id, '', null)),
    ].sort(byMeCaptainName),
    guests: row.event_guests
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((g) => {
        const name = g.added_by ? nameOf.get(g.added_by) : undefined
        return {
          id: g.id,
          name: g.name,
          initials: initials(g.name),
          addedBy: name ? { id: g.added_by!, name, isMe: g.added_by === userId } : null,
          playerId: g.user_id,
          canRemove: g.added_by === userId || roleOf(team, userId).isStaff,
        }
      }),
    invites: row.player_invites
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name, 'pt'))
      .map((i) => ({ id: i.user_id, name: i.name, initials: initials(i.name), position: toPosition(i.position), status: i.status as InviteStatus })),
    sides: row.event_sides.map((s) => ({ id: s.user_id ?? s.guest_id, guestName: s.guest_name, side: s.side as Side })),
    match,
    tournament,
  }
}

/** The tournaments behind these games. Most teams aren't in any, and then there's nothing to ask. */
async function tournamentDays(games: GameRow[], of: { p_team_id: string } | { p_event_id: string }) {
  const rows = games.some((g) => g.tournament_day) ? must(await supabase.rpc('tournament_games', of)) : []
  return new Map(rows.map((row) => [row.event_id, toTournamentDay(row.tournament)]))
}

const settings = (input: GameInput) => ({
  p_date: input.date,
  p_time: input.time,
  p_duration_minutes: input.durationMinutes,
  p_venue: input.venue,
  p_address: input.address,
  p_min_players: input.minPlayers,
  p_cost_cents: input.costCents,
  p_deadline_hours: input.deadlineHours,
})

export const liveGames: GamesApi = {
  async getGames(teamId) {
    const userId = me()
    const team = await pickTeam(teamId)
    const [members, games, venues, matches] = await Promise.all([
      selectMembers(team.id),
      selectGames().eq('team_id', team.id).gt('ends_at', new Date().toISOString()).order('starts_at').limit(60),
      supabase.from('venues').select('name, address').eq('team_id', team.id).order('updated_at', { ascending: false }).limit(6),
      supabase.rpc('event_matches', { p_team_id: team.id }),
    ])
    const memberRows = must(members)
    const gameRows = must(games)
    const matchOf = new Map(must(matches).map((m) => [m.event_id, toMatch(m.match)]))
    const tournamentOf = await tournamentDays(gameRows, { p_team_id: team.id })
    return {
      team: { id: team.id, name: team.name },
      role: roleOf(team, userId),
      games: gameRows.map((row) => toGame(row, memberRows, team, userId, matchOf.get(row.id) ?? null, tournamentOf.get(row.id) ?? null)),
      venues: must(venues),
    }
  },

  async getGame(gameId) {
    const userId = me()
    const result = await selectGames().eq('id', gameId).maybeSingle()
    // 22P02: the link has something that isn't an id at all.
    if (result.error && result.error.code !== '22P02') done(result)
    const row = result.data
    if (!row) throw new RefusedError('game_not_found')
    const [team, members, matches, tournaments] = await Promise.all([
      supabase.from('teams').select('id, name, admin_id, captain_id').eq('id', row.team_id).single(),
      selectMembers(row.team_id),
      row.match_id ? supabase.rpc('event_matches', { p_event_id: gameId }) : null,
      tournamentDays([row], { p_event_id: gameId }),
    ])
    const teamRow = must(team)
    const match = matches && must(matches)[0]
    return {
      team: { id: teamRow.id, name: teamRow.name },
      role: roleOf(teamRow, userId),
      game: toGame(row, must(members), teamRow, userId, match ? toMatch(match.match) : null, tournaments.get(gameId) ?? null),
    }
  },

  createGame: async (teamId, kind, input, weekly) => must(await supabase.rpc('create_event', { p_team_id: teamId, p_kind: kind, ...settings(input), p_weekly: weekly })),
  updateGame: async (gameId, input, scope) => done(await supabase.rpc('update_event', { p_event_id: gameId, ...settings(input), p_scope: scope })),
  setCancelled: async (gameId, cancelled) => done(await supabase.rpc('set_event_cancelled', { p_event_id: gameId, p_cancelled: cancelled })),
  stopRepeating: async (gameId) => done(await supabase.rpc('stop_series', { p_event_id: gameId })),

  async setRsvp(gameId, status, tappedAt) {
    // The generated types don't know that an empty status is allowed: it takes the answer back.
    const vote = { p_event_id: gameId, p_status: status as string, p_age_seconds: await secondsSince(tappedAt) }
    const [answer] = must(await supabase.rpc('set_rsvp', vote).abortSignal(AbortSignal.timeout(GIVE_UP_AFTER_MS)))
    if (!answer) throw new Error('set_rsvp returned nothing')
    return { status: answer.status as RsvpStatus | null, late: answer.late }
  },

  addGuest: async (gameId, name) => must(await supabase.rpc('add_guest', { p_event_id: gameId, p_name: name })),
  removeGuest: async (guestId) => done(await supabase.rpc('remove_guest', { p_guest_id: guestId })),

  getRatings: async (teamId) => Object.fromEntries(must(await supabase.from('member_ratings').select('user_id, score').eq('team_id', teamId)).map((r) => [r.user_id, r.score])),
  setSides: async (gameId, bibs, noBibs) => done(await supabase.rpc('set_sides', { p_event_id: gameId, p_bibs: bibs, p_no_bibs: noBibs })),
}
