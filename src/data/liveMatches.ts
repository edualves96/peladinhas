import { supabase } from '@/lib/supabase'
import type { GameInput } from './games'
import { done, must } from './live'
import type { ChallengeVM, MatchesApi, MatchVM } from './matches'

// Matches between teams from the real database. It only answers through functions, so nobody reads the other team's rows.

/** What event_matches() returns for one game. */
interface MatchRow {
  opponent: string
  linked: boolean
  city: string | null
  captain: string | null
  going?: number
  cancelled_by_opponent?: boolean
  code?: string
  invited?: string | null
  declined?: boolean
  change?: { id: string; mine: boolean; starts_at: string; ends_at: string; venue: string | null; address: string | null }
}

export function toMatch(row: unknown): MatchVM {
  const { cancelled_by_opponent: cancelledByOpponent, invited: invitedId, change, ...rest } = row as MatchRow
  return {
    ...rest,
    cancelledByOpponent,
    invitedId,
    change: change && { id: change.id, mine: change.mine, startsAt: change.starts_at, endsAt: change.ends_at, venue: change.venue, address: change.address },
  }
}

interface ChallengeRow {
  state: ChallengeVM['state']
  event_id?: string
  terms: string
  team: string
  city: string
  captain: string
  starts_at: string
  ends_at: string
  venue: string
  address: string
  cost_cents: number
  teams: { id: string; name: string; invited: boolean }[]
  plays_elsewhere: boolean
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

export const liveMatches: MatchesApi = {
  create: async (teamId, input, opponent) =>
    must(await supabase.rpc('create_match', { p_team_id: teamId, ...settings(input), p_opponent: opponent.name, p_opponent_id: opponent.id ?? undefined })),
  update: async (gameId, input, opponent) =>
    must(await supabase.rpc('update_match', { p_event_id: gameId, ...settings(input), p_opponent: opponent.name, p_opponent_id: opponent.id ?? undefined })) as 'saved' | 'proposed',
  answerChange: async (gameId, changeId, accept) => done(await supabase.rpc('answer_match_change', { p_event_id: gameId, p_proposal_id: changeId, p_accept: accept })),
  withdrawChange: async (gameId) => done(await supabase.rpc('withdraw_match_change', { p_event_id: gameId })),
  getPastOpponents: async (teamId) => must(await supabase.rpc('past_opponents', { p_team_id: teamId })),

  async getChallenge(code) {
    const row = must(await supabase.rpc('challenge_preview', { p_code: code })) as unknown as ChallengeRow
    if (row.state !== 'open') return { state: row.state, gameId: row.event_id }
    const { team, city, captain, venue, address, teams, terms } = row
    return {
      ...{ state: 'open', gameId: row.event_id, team, city, captain, venue, address, teams, terms },
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      costCents: row.cost_cents,
      playsElsewhere: row.plays_elsewhere,
    }
  },
  accept: async (code, teamId, terms) => must(await supabase.rpc('accept_challenge', { p_code: code, p_team_id: teamId, p_terms: terms })),
  decline: async (code, teamId) => done(await supabase.rpc('decline_challenge', { p_code: code, p_team_id: teamId })),
  getMyChallenges: async () =>
    must(await supabase.rpc('my_challenges')).map((c) => ({ code: c.code, teamId: c.team_id, team: c.team, opponent: c.opponent, startsAt: c.starts_at, venue: c.venue })),
}
