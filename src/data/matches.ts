import type { GameInput } from './games'

// Matches against another team (M10). Each team has its own game, with its own answers and guests. This is what
// they share, and what one may know about the other: name, city, captain and how many are going (docs/MATCHES.md).
// Only the real app has them: the demo has no second team to play against.

/** A new day, time or pitch that waits for the other team. */
export interface MatchChangeVM {
  id: string
  /** Asked by my team, so the other one answers. */
  mine: boolean
  startsAt: string
  endsAt: string
  /** Null when the pitch stays. */
  venue: string | null
  address: string | null
}

export interface MatchVM {
  opponent: string
  /** Both teams have it. Before that it's only in ours, and whoever has the link can accept. */
  linked: boolean
  city: string | null
  captain: string | null
  /** How many are going on the other side. */
  going?: number
  /** Only once an accepted match is cancelled. */
  cancelledByOpponent?: boolean
  /** For the link. Captain and admin only, until a team accepts. */
  code?: string
  /** The team it was picked for, if any, and whether it said no. */
  invitedId?: string | null
  declined?: boolean
  /** Captain and admin only. */
  change?: MatchChangeVM
}

export interface OpponentVM {
  id: string
  name: string
  city: string
}

/** Who it's against. The id is only for a team picked from the ones already played. */
export interface OpponentInput {
  name: string
  id: string | null
}

interface OpenChallengeVM {
  state: 'open'
  /** Set when it's the challenge of a team of mine. */
  gameId?: string
  /** What a "yes" is about. If the match changes meanwhile, the database asks to look again. */
  terms: string
  team: string
  city: string
  captain: string
  startsAt: string
  endsAt: string
  venue: string
  address: string
  costCents: number
  /** The teams I can say yes for. */
  teams: { id: string; name: string; invited: boolean }[]
  /** I'm in some other team, even if I can't say yes for it. */
  playsElsewhere: boolean
}

/** What opening the link shows. */
export type ChallengeVM = OpenChallengeVM | { state: 'not_found' | 'taken' | 'cancelled' | 'started'; gameId?: string }

/** A challenge that waits for an answer from a team I run. */
export interface MyChallengeVM {
  code: string
  teamId: string
  team: string
  opponent: string
  startsAt: string
  venue: string
}

export interface MatchesApi {
  create(teamId: string, input: GameInput, opponent: OpponentInput): Promise<string>
  /** 'proposed': the other team has to accept the new day, time or pitch first. */
  update(gameId: string, input: GameInput, opponent: OpponentInput): Promise<'saved' | 'proposed'>
  answerChange(gameId: string, changeId: string, accept: boolean): Promise<void>
  withdrawChange(gameId: string): Promise<void>
  /** Teams mine has already played, for the captain and the admin. */
  getPastOpponents(teamId: string): Promise<OpponentVM[]>
  getChallenge(code: string): Promise<ChallengeVM>
  /** Returns my team's new game. */
  accept(code: string, teamId: string, terms: string): Promise<string>
  decline(code: string, teamId: string): Promise<void>
  getMyChallenges(): Promise<MyChallengeVM[]>
}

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

/** The code in a challenge's link, wherever it is in a pasted message. Null when there's no such link. */
export const challengeCodeIn = (text: string): string | null => /\/desafio\/([a-z0-9]+)/i.exec(text)?.[1]?.toUpperCase() ?? null

/** For the ones still worth answering, on a copy saved on the device. */
export const currentChallenges = (challenges: MyChallengeVM[], now = Date.now()) => challenges.filter((c) => new Date(c.startsAt).getTime() > now)

/** Half the field, which is what a team usually pays in a match. */
export const halfOf = (cents: number) => Math.round(cents / 2)
