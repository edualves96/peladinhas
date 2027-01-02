import { initials } from '@/lib/format'
import { toPosition } from '@/lib/positions'
import { savedSession, supabase } from '@/lib/supabase'
import { byMeThenName, normaliseCode, RefusedError, roleOf, type InviteVM, type MemberVM, type TeamsApi } from './teams'

// Teams from the real database. The rules live there (see supabase/migrations): reads only return
// what this person may see, and every change is a function that checks who is asking.

/** Codes our database functions raise on purpose. Anything else is a fault, not an answer. */
const REFUSALS = [
  'team_full', 'invite_not_found', 'admin_must_hand_over', 'too_many_teams',
  'not_admin', 'not_captain', 'not_member', 'no_profile', 'not_signed_in',
  'not_staff', 'bad_date', 'too_many_games', 'game_not_found', 'game_started', 'game_cancelled',
  'not_your_guest', 'too_many_guests', 'reminded_recently', 'quiet_hours', 'nobody_to_remind',
  'poll_not_found', 'poll_closed', 'too_many_polls',
  'game_not_started', 'already_recorded', 'bad_expense', 'nobody_to_split', 'expense_not_found', 'not_payer', 'bad_action', 'nobody_owes',
  'no_area', 'adults_only', 'pitch_not_marked', 'game_complete', 'too_many_searches', 'too_many_invites', 'player_unavailable', 'no_invite',
  'game_over', 'side_empty',
  'team_paused', 'plan_off', 'no_consent', 'bad_plan', 'paid_far_ahead', 'too_many_packs', 'too_many_tries', 'payment_not_found', 'payment_refunded', 'payments_unavailable', 'too_many_requests',
  'match_linked', 'match_cancelled', 'match_changed', 'bad_opponent', 'too_many_challenges', 'challenge_not_found', 'challenge_taken', 'challenge_cancelled', 'own_challenge', 'opponent_unavailable', 'bad_result', 'result_closed', 'too_many_scorers',
  'team_not_ready', 'too_many_asked', 'team_unavailable', 'challenge_withdrawn',
  'tournament_not_found', 'tournament_closed', 'tournament_changed', 'tournament_started', 'tournament_too_long', 'round_too_long', 'next_match_played', 'tournament_invite_not_found', 'tournament_invite_taken', 'bad_name',
  'too_many_tournaments', 'teams_dont_fit', 'tournament_full', 'team_name_taken', 'tournament_not_published', 'tournament_published', 'penalties_needed', 'too_few_teams', 'bad_tournament_size', 'too_long',
  'scorers_over_score', 'too_many_helpers', 'helper_invite_not_found', 'tournament_game', 'tournament_team_linked',
  'tournament_not_begun', 'match_playing', 'next_match_playing',
  'external_not_found', 'bad_days',
  'coach_off', 'coach_day_over', 'coach_month_over', 'coach_unavailable',
  'not_manager', 'person_not_found', 'team_not_found', 'request_closed', 'team_is_free', 'nothing_to_end',
]

export function toError(error: { code?: string; message: string }): Error {
  if (REFUSALS.includes(error.message)) return new RefusedError(error.message)
  // The login couldn't be renewed, so the question went out as a logged-out visitor. Not an answer:
  // what's saved on the device stays, and it works again once the login does.
  if (error.message.startsWith('permission denied')) return new Error(error.message)
  // Refused by a rule on the table itself: no permission, or a value outside its limits.
  if (error.code === '42501' || error.code === '23514') return new RefusedError('not_allowed')
  return new Error(error.message)
}

export function must<T>(result: { data: T; error: { code?: string; message: string } | null }): NonNullable<T> {
  if (result.error) throw toError(result.error)
  return result.data as NonNullable<T>
}

export function done(result: { error: { code?: string; message: string } | null }) {
  if (result.error) throw toError(result.error)
}

export function me(): string {
  const session = savedSession()
  if (!session) throw new RefusedError('not_signed_in')
  return session.user.id
}

/**
 * How long ago an answer was tapped, for sending it. First renews the login if it's due, however long
 * that takes, so the time is worked out after any wait. The server's clock does the rest. Whoever calls
 * this gives the request itself 10 seconds (GIVE_UP_AFTER_MS): with one bar of signal it can hang for minutes, and it's
 * better to say so and try again.
 */
export async function secondsSince(tappedAt: number): Promise<number> {
  await supabase.auth.getSession()
  return Math.max(0, Date.now() - tappedAt) / 1000
}

/** The chosen team, or the first one when none is chosen or it's no longer mine. */
export async function pickTeam(teamId: string | null) {
  const teams = must(await supabase.from('teams').select('id, name, city, admin_id, captain_id, max_members, created_at').order('created_at'))
  const team = teams.find((t) => t.id === teamId) ?? teams[0]
  if (!team) throw new RefusedError('no_team')
  return team
}

export const liveTeams: TeamsApi = {
  async getMyTeams() {
    const userId = me()
    const teams = must(await supabase.from('teams').select('id, name, admin_id, captain_id').order('created_at'))
    return teams.map((t) => ({ id: t.id, name: t.name, role: roleOf(t, userId) }))
  },

  async getTeam(teamId) {
    const userId = me()
    const team = await pickTeam(teamId)
    const [membersResult, ratingsResult, inviteResult, nextGameResult] = await Promise.all([
      supabase.from('team_members').select('user_id, profiles(display_name, position)').eq('team_id', team.id),
      supabase.from('member_ratings').select('user_id, score').eq('team_id', team.id),
      supabase.from('team_invites').select('code').eq('team_id', team.id).maybeSingle(),
      supabase.from('events').select('starts_at, event_series!inner(active)').eq('team_id', team.id).eq('kind', 'game').eq('status', 'scheduled')
        .eq('event_series.active', true).gt('ends_at', new Date().toISOString()).order('starts_at').limit(1),
    ])
    const role = roleOf(team, userId)
    const scores = new Map(must(ratingsResult).map((r) => [r.user_id, r.score]))
    done(inviteResult)
    const members: MemberVM[] = must(membersResult).map((m) => {
      const name = m.profiles.display_name
      return {
        id: m.user_id,
        name,
        initials: initials(name),
        position: toPosition(m.profiles.position),
        isMe: m.user_id === userId,
        isCaptain: m.user_id === team.captain_id,
        isAdmin: m.user_id === team.admin_id,
        score: role.isStaff ? (scores.get(m.user_id) ?? null) : undefined,
      }
    })
    return {
      team: { id: team.id, name: team.name, city: team.city, createdAt: team.created_at, max: team.max_members, gameTime: must(nextGameResult)[0]?.starts_at ?? null },
      role,
      members: members.sort(byMeThenName),
      canSeeScores: role.isStaff,
      canEditScores: role.isCaptain,
      inviteCode: inviteResult.data?.code ?? '',
      canRenewInvite: role.isAdmin,
      canSimulateJoins: false,
    }
  },

  async getInvite(code): Promise<InviteVM> {
    const [invite] = must(await supabase.rpc('invite_preview', { p_code: normaliseCode(code) }))
    if (!invite) return { found: false }
    return {
      found: true,
      team: { name: invite.name, city: invite.city, max: invite.max_members },
      invitedBy: invite.admin_name,
      gameTime: null,
      members: invite.members,
      full: invite.members >= invite.max_members,
      alreadyIn: invite.already_member,
      otherTeam: null,
    }
  },

  createTeam: async (input) => must(await supabase.rpc('create_team', { p_name: input.name, p_city: input.city })),
  joinByCode: async (code) => must(await supabase.rpc('join_team', { p_code: normaliseCode(code) })),
  renewInvite: async (teamId) => done(await supabase.rpc('renew_invite', { p_team_id: teamId })),
  setRating: async (teamId, memberId, score) => done(await supabase.rpc('set_rating', { p_team_id: teamId, p_user_id: memberId, p_score: score })),
  makeCaptain: async (teamId, memberId) => done(await supabase.rpc('set_captain', { p_team_id: teamId, p_user_id: memberId })),
  makeAdmin: async (teamId, memberId) => done(await supabase.rpc('transfer_admin', { p_team_id: teamId, p_user_id: memberId })),
  removeMember: async (teamId, memberId) => done(await supabase.rpc('remove_member', { p_team_id: teamId, p_user_id: memberId })),
  leaveTeam: async (teamId) => done(await supabase.rpc('leave_team', { p_team_id: teamId })),
}
