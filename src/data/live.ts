import { initials } from '@/lib/format'
import { toPosition } from '@/lib/positions'
import { supabase } from '@/lib/supabase'
import { byMeThenName, normaliseCode, RefusedError, roleOf, type InviteVM, type MemberVM, type TeamsApi } from './teams'

// Teams from the real database. The rules live there (see supabase/migrations): reads only return
// what this person may see, and every change is a function that checks who is asking.

/** Codes our database functions raise on purpose. Anything else is a fault, not an answer. */
const REFUSALS = [
  'team_full', 'invite_not_found', 'admin_must_hand_over', 'too_many_teams',
  'not_admin', 'not_captain', 'not_member', 'no_profile', 'not_signed_in',
]

export function toError(error: { code?: string; message: string }): Error {
  if (REFUSALS.includes(error.message)) return new RefusedError(error.message)
  // Refused by a rule on the table itself: no permission, or a value outside its limits.
  if (error.code === '42501' || error.code === '23514') return new RefusedError('not_allowed')
  return new Error(error.message)
}

function must<T>(result: { data: T; error: { code?: string; message: string } | null }): NonNullable<T> {
  if (result.error) throw toError(result.error)
  return result.data as NonNullable<T>
}

function done(result: { error: { code?: string; message: string } | null }) {
  if (result.error) throw toError(result.error)
}

async function me(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new RefusedError('not_signed_in')
  return data.session.user.id
}

export const liveTeams: TeamsApi = {
  async getMyTeams() {
    const userId = await me()
    const teams = must(await supabase.from('teams').select('id, name, admin_id, captain_id').order('created_at'))
    return teams.map((t) => ({ id: t.id, name: t.name, role: roleOf(t, userId) }))
  },

  async getTeam(teamId) {
    const userId = await me()
    const teams = must(await supabase.from('teams').select('id, name, city, admin_id, captain_id, max_members, created_at').order('created_at'))
    const team = teams.find((t) => t.id === teamId) ?? teams[0]
    if (!team) throw new RefusedError('no_team')
    const [membersResult, ratingsResult, inviteResult] = await Promise.all([
      supabase.from('team_members').select('user_id, profiles(display_name, position)').eq('team_id', team.id),
      supabase.from('member_ratings').select('user_id, score').eq('team_id', team.id),
      supabase.from('team_invites').select('code').eq('team_id', team.id).maybeSingle(),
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
      team: { id: team.id, name: team.name, city: team.city, createdAt: team.created_at, max: team.max_members, gameTime: null },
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
