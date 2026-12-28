import { supabase } from '@/lib/supabase'
import type { GameInput } from './games'
import { done, must } from './live'
import { toOpenTeam, toTeamResults, type ChallengeVM, type Level, type MatchesApi, type TeamBand } from './matches'

// Matches between teams from the real database. It only answers through functions, so nobody reads the other team's rows.

interface ChallengeRow {
  state: ChallengeVM['state']
  event_id?: string
  terms: string
  team: string
  city: string
  captain: string | null
  level?: Level | null
  matches?: number
  starts_at: string
  ends_at: string
  venue: string
  address: string
  cost_cents: number
  teams: { id: string; name: string; invited: boolean; up_to_km?: TeamBand }[]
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
    const { team, city, captain, level, matches, venue, address, terms } = row
    return {
      ...{ state: 'open', gameId: row.event_id, team, city, captain, level, matches, venue, address, terms },
      teams: row.teams.map(({ up_to_km: upToKm, ...rest }) => ({ ...rest, upToKm })),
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

  saveResult: async (gameId, { us, them, players, version }) =>
    done(await supabase.rpc('save_match_result', { p_event_id: gameId, p_us: us, p_them: them, p_players: players, p_version: version })),
  confirmResult: async (gameId, us, them) => done(await supabase.rpc('confirm_match_result', { p_event_id: gameId, p_us: us, p_them: them })),
  getTeamResults: async (teamId) => toTeamResults(must(await supabase.rpc('team_results', { p_team_id: teamId }))),

  getOpenTeam: async (teamId) => toOpenTeam(must(await supabase.rpc('open_team_settings', { p_team_id: teamId }))),
  saveTeamArea: async (teamId, area, { lat, lon }) => done(await supabase.rpc('save_open_area', { p_team_id: teamId, p_area: area, p_lat: lat, p_lon: lon })),
  forgetTeamArea: async (teamId) => done(await supabase.rpc('forget_open_area', { p_team_id: teamId })),
  saveOpenTeam: async (teamId, { open, level, maxKm, days, adult }) =>
    done(await supabase.rpc('save_open_team', { p_team_id: teamId, p_open: open, p_level: level, p_max_distance_km: maxKm, p_days: days, p_adult: adult })),
  savePhone: async (teamId, phone) => done(await supabase.rpc('save_staff_phone', { p_team_id: teamId, p_phone: phone ?? undefined })),
  unblock: async (teamId, blockedId) => done(await supabase.rpc('unblock_team', { p_team_id: teamId, p_blocked_id: blockedId })),
  findOpponents: async (gameId) =>
    must(await supabase.rpc('find_opponents', { p_event_id: gameId })).map(({ up_to_km: upToKm, level, ...rest }) => ({ ...rest, level: level as Level, upToKm: upToKm as TeamBand })),
  challenge: async (gameId, teamIds) => must(await supabase.rpc('challenge_teams', { p_event_id: gameId, p_team_ids: teamIds })),
  takeBack: async (gameId, teamId) => done(await supabase.rpc('withdraw_challenge', { p_event_id: gameId, p_team_id: teamId })),
  block: async (teamId, code) => done(await supabase.rpc('block_team', { p_team_id: teamId, p_code: code })),
  getContacts: async (gameId) => must(await supabase.rpc('match_contacts', { p_event_id: gameId })),
}
