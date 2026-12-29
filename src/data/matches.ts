import type { GameInput } from './games'
import type { Point } from './players'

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

export interface ScorerVM {
  name: string
  goals: number
}

/** The score, with my team first (M11). */
export interface MatchResultVM {
  /** waiting: one team wrote it and the other has until countsAt. disputed: each says something else. final: it counts. */
  state: 'waiting' | 'disputed' | 'final'
  us: number
  them: number
  /** My team wrote or confirmed it. Otherwise it's what the other one says. */
  mine: boolean
  /** What the other team says, in a dispute. */
  theirs?: { us: number; them: number }
  /** It counts for both teams, so nobody can change it. Against a team that isn't on 5aside it never closes. */
  closed: boolean
  countsAt?: string
  /** Goes back when saving: what someone else wrote meanwhile is never lost without being seen. */
  version: string
  /** Who played for my team. Missing until its captain or admin writes it. */
  lineup?: (ScorerVM & { id: string })[]
  theirScorers: ScorerVM[]
}

/** How seriously a team plays, for whoever thinks of playing against it (M12). */
export const LEVELS = ['casual', 'medium', 'competitive'] as const
export type Level = (typeof LEVELS)[number]

/** How far a team's usual area is from the pitch. As with players, it never says more than this. */
export const TEAM_BANDS = [5, 10, 20] as const
export type TeamBand = (typeof TEAM_BANDS)[number]

/** How many teams can be thinking about the same match. The first to accept gets it. */
export const MAX_ASKED = 5

export interface AskedTeamVM {
  id: string
  name: string
  status: 'pending' | 'declined'
}

export interface MatchVM {
  /** Null while nobody knows who it's against. For a title, use against(). */
  opponent: string | null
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
  /** Without an opponent yet: the teams that were asked, apart from the ones it was taken back from. Captain and admin only. */
  asked?: AskedTeamVM[]
  /** Captain and admin only. */
  change?: MatchChangeVM
  /**
   * Missing until someone writes it. Not called "result", like the database's: the version of the app before
   * this one kept that one on the device as it came, and it would be read as if it were this.
   */
  score?: MatchResultVM
}

/** A match that was played, for "Resultados". */
export interface PlayedMatchVM {
  /** Its own only when it's a tournament's, where one game can have several. Missing in copies saved on the device before M15. */
  id?: string
  gameId: string
  opponent: string | null
  /** The tournament's name, when it's from one. The result is the organiser's. */
  tournament?: string | null
  startsAt: string
  endsAt: string
  /** Null while nobody wrote the score. */
  result: { state: MatchResultVM['state']; us: number; them: number; mine: boolean; usPens?: number | null; themPens?: number | null; noShow?: 'us' | 'them' | null } | null
}

export interface TeamResultsVM {
  /** Only scores that count. */
  record: { won: number; drawn: number; lost: number; scored: number; conceded: number }
  /** Latest first. */
  matches: PlayedMatchVM[]
  /** Members who played at least once, best scorers first. */
  players: { id: string; name: string; matches: number; goals: number }[]
}

export interface ResultInput {
  us: number
  them: number
  /** Who played, with their goals. A person's id, or a guest's. */
  players: { id: string; goals: number }[]
  /** The version of the result that was on the screen. Undefined when there was none. */
  version: string | undefined
}

export interface OpponentVM {
  id: string
  name: string
  city: string
}

/** "Aberta a desafios": only the team's captain and admin see this. */
export interface OpenTeamVM {
  team: string
  /** Null until they choose one. */
  area: string | null
  /** About 1 km around where they said. */
  point: Point | null
  level: Level | null
  /** Someone has said that everyone in the team is 18 or older. */
  adult: boolean
  open: boolean
  maxKm: TeamBand
  /** 0 = Monday. */
  days: number[]
  /** My own number, for the other team's captain and admin. Not the captain's if I'm the admin. */
  phone: string | null
  blocked: { id: string; name: string }[]
}

export interface OpenTeamInput {
  open: boolean
  level: Level
  maxKm: TeamBand
  days: number[]
  /** They've just said so. Asked each time it's switched on. */
  adult: boolean
}

/** A team that could play this match: all that's shown before it accepts. */
export interface FoundTeamVM {
  id: string
  name: string
  city: string
  level: Level
  /** Played on 5aside. */
  matches: number
  upToKm: TeamBand
}

/** The other team's captain or admin, if they shared their number. */
export interface ContactVM {
  name: string
  phone: string
}

/** Who it's against. The id is only for a team picked from the ones already played. Without a name, nobody yet. */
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
  /** Null when it was found by searching: names are only shown once it's accepted. */
  captain: string | null
  /** Only when it was found by searching. */
  level?: Level | null
  matches?: number
  startsAt: string
  endsAt: string
  venue: string
  address: string
  costCents: number
  /** The teams I can say yes for. */
  teams: { id: string; name: string; invited: boolean; upToKm?: TeamBand }[]
  /** I'm in some other team, even if I can't say yes for it. */
  playsElsewhere: boolean
}

/** What opening the link shows. */
export type ChallengeVM = OpenChallengeVM | { state: 'not_found' | 'taken' | 'cancelled' | 'started' | 'withdrawn'; gameId?: string }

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
  saveResult(gameId: string, input: ResultInput): Promise<void>
  /** The other team's score is right. It's about the one on the screen, with my team first. */
  confirmResult(gameId: string, us: number, them: number): Promise<void>
  getTeamResults(teamId: string): Promise<TeamResultsVM>
  getOpenTeam(teamId: string): Promise<OpenTeamVM>
  saveTeamArea(teamId: string, area: string, at: Point): Promise<void>
  forgetTeamArea(teamId: string): Promise<void>
  saveOpenTeam(teamId: string, input: OpenTeamInput): Promise<void>
  /** Mine, or null to take it away. */
  savePhone(teamId: string, phone: string | null): Promise<void>
  unblock(teamId: string, blockedId: string): Promise<void>
  /** Teams open to challenges near this match's pitch, nearest first. Each search counts. */
  findOpponents(gameId: string): Promise<FoundTeamVM[]>
  challenge(gameId: string, teamIds: string[]): Promise<number>
  takeBack(gameId: string, teamId: string): Promise<void>
  /** Says no to everything that team asked, and neither finds the other again. */
  block(teamId: string, code: string): Promise<void>
  /** From the moment a match is accepted until the day after it's played. */
  getContacts(gameId: string): Promise<ContactVM[]>
}

/** What event_matches() returns for one game. */
interface MatchRow {
  opponent: string | null
  linked: boolean
  city: string | null
  captain: string | null
  going?: number
  cancelled_by_opponent?: boolean
  code?: string
  invited?: string | null
  declined?: boolean
  teams?: AskedTeamVM[]
  change?: { id: string; mine: boolean; starts_at: string; ends_at: string; venue: string | null; address: string | null }
  result?: {
    state: MatchResultVM['state']
    us: number
    them: number
    mine: boolean
    their_us?: number
    their_them?: number
    closed: boolean
    counts_at?: string
    version: string
    lineup?: MatchResultVM['lineup']
    their_scorers?: ScorerVM[]
  }
}

function toResult({ their_us, their_them, counts_at: countsAt, their_scorers: theirScorers = [], ...rest }: NonNullable<MatchRow['result']>): MatchResultVM {
  return { ...rest, countsAt, theirScorers, theirs: their_us === undefined || their_them === undefined ? undefined : { us: their_us, them: their_them } }
}

export function toMatch(row: unknown): MatchVM {
  const { cancelled_by_opponent: cancelledByOpponent, invited: invitedId, teams: asked, change, result, ...rest } = row as MatchRow
  return {
    ...rest,
    cancelledByOpponent,
    invitedId,
    asked,
    change: change && { id: change.id, mine: change.mine, startsAt: change.starts_at, endsAt: change.ends_at, venue: change.venue, address: change.address },
    score: result && toResult(result),
  }
}

/** What team_results() returns. */
interface TeamResultsRow {
  record: TeamResultsVM['record']
  matches: {
    event_id: string
    opponent: string | null
    starts_at: string
    ends_at: string
    state: MatchResultVM['state'] | null
    us: number | null
    them: number | null
    mine: boolean
    match_id: string | null
    tournament: string | null
    us_pens: number | null
    them_pens: number | null
    no_show: 'us' | 'them' | null
  }[]
  players: TeamResultsVM['players']
}

export function toTeamResults(row: unknown): TeamResultsVM {
  const { record, matches, players } = row as TeamResultsRow
  return {
    record,
    players,
    matches: matches.map((m) => ({
      id: m.match_id ?? m.event_id,
      gameId: m.event_id,
      opponent: m.opponent,
      tournament: m.tournament,
      startsAt: m.starts_at,
      endsAt: m.ends_at,
      result: m.state && { state: m.state, us: m.us!, them: m.them!, mine: m.mine, usPens: m.us_pens, themPens: m.them_pens, noShow: m.no_show },
    })),
  }
}

/** What the captain or the admin has to do about it, if anything. */
export function resultStep(result: PlayedMatchVM['result'] | undefined): 'write' | 'confirm' | 'settle' | null {
  if (!result) return 'write'
  if (result.state === 'disputed') return 'settle'
  return result.state === 'waiting' && !result.mine ? 'confirm' : null
}

const DAY = 24 * 60 * 60 * 1000

/** For Início: matches from the last week that wait for the captain or the admin, and the latest score for three days. */
export function recentMatches(matches: PlayedMatchVM[], isStaff: boolean, now = Date.now()): PlayedMatchVM[] {
  const since = (m: PlayedMatchVM) => now - new Date(m.endsAt).getTime()
  const latest = matches.find((m) => m.result)
  return matches.filter((m) => (isStaff && resultStep(m.result) && since(m) < 7 * DAY) || (m === latest && since(m) < 3 * DAY))
}

/** What open_team_settings() returns. */
interface OpenTeamRow extends Omit<OpenTeamVM, 'point' | 'maxKm'> {
  lat: number | null
  lon: number | null
  max_km: TeamBand
}

export function toOpenTeam(row: unknown): OpenTeamVM {
  const { lat, lon, max_km: maxKm, ...rest } = row as OpenTeamRow
  return { ...rest, maxKm, point: lat === null || lon === null ? null : { lat, lon } }
}

/** How many more teams can be challenged to this match now. */
export const placesToAsk = (match: MatchVM) => MAX_ASKED - (match.asked?.filter((a) => a.status === 'pending').length ?? (match.invitedId ? 1 : 0))

/** The code in a challenge's link, wherever it is in a pasted message. Null when there's no such link. */
export const challengeCodeIn = (text: string): string | null => /\/desafio\/([a-z0-9]+)/i.exec(text)?.[1]?.toUpperCase() ?? null

/** For the ones still worth answering, on a copy saved on the device. */
export const currentChallenges = (challenges: MyChallengeVM[], now = Date.now()) => challenges.filter((c) => new Date(c.startsAt).getTime() > now)

/** Half the field, which is what a team usually pays in a match. */
export const halfOf = (cents: number) => Math.round(cents / 2)
