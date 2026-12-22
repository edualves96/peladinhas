import type { Position } from '@/lib/positions'

// What the team screens read and do. Two sources implement it: the real database
// (live.ts) and the demo (demo.ts). The screens don't know which one they're on.

/** The answer was "no": not allowed, not found, team full… Asking again won't help. */
export class RefusedError extends Error {
  /** A short code such as "team_full" (see errors.* in the translations). */
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

export interface Role {
  isAdmin: boolean
  isCaptain: boolean
  isStaff: boolean
}

export interface TeamSummary {
  id: string
  name: string
  role: Role
}

export interface MemberVM {
  id: string
  name: string
  initials: string
  position: Position | null
  isMe: boolean
  isCaptain: boolean
  isAdmin: boolean
  /** Missing for plain members, who never receive scores. Null when there's no score yet. */
  score?: number | null
}

export interface TeamVM {
  team: { id: string; name: string; city: string; createdAt: string; max: number; gameTime: string | null }
  role: Role
  members: MemberVM[]
  canSeeScores: boolean
  canEditScores: boolean
  inviteCode: string
  canRenewInvite: boolean
  /** Demo only: pretend that players accepted the invite. */
  canSimulateJoins: boolean
}

export type InviteVM =
  | { found: false }
  | {
      found: true
      team: { name: string; city: string; max: number }
      invitedBy: string
      gameTime: string | null
      members: number
      full: boolean
      alreadyIn: boolean
      /** Demo only: accounts there have a single team. */
      otherTeam: string | null
    }

export interface NewTeam {
  name: string
  city: string
  /** The weekly game. Only the demo has games so far. */
  game?: {
    /** 0 = Monday. */
    weekday: number
    /** "21:00" */
    time: string
    venue: string
    costCents: number
  }
}

export interface TeamsApi {
  getMyTeams(): Promise<TeamSummary[]>
  /** The chosen team, or the first one when none is chosen. Refused with "no_team" without any. */
  getTeam(teamId: string | null): Promise<TeamVM>
  getInvite(code: string): Promise<InviteVM>
  /** Both return the id of the team they lead to. */
  createTeam(input: NewTeam): Promise<string>
  joinByCode(code: string): Promise<string>
  renewInvite(teamId: string): Promise<void>
  setRating(teamId: string, memberId: string, score: number): Promise<void>
  makeCaptain(teamId: string, memberId: string): Promise<void>
  makeAdmin(teamId: string, memberId: string): Promise<void>
  removeMember(teamId: string, memberId: string): Promise<void>
  leaveTeam(teamId: string): Promise<void>
}

export const roleOf = (team: { admin_id: string; captain_id: string }, userId: string): Role => {
  const isAdmin = team.admin_id === userId
  const isCaptain = team.captain_id === userId
  return { isAdmin, isCaptain, isStaff: isAdmin || isCaptain }
}

/** Me first, then by name. */
export const byMeThenName = (a: MemberVM, b: MemberVM) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name, 'pt')

/** Accepts a code or a whole invite link, in any case. */
export const normaliseCode = (text: string) => (text.trim().replace(/\/+$/, '').split('/').pop() ?? '').toUpperCase()
