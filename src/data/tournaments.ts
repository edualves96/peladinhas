// Tournaments (M13, M14): whoever organises one prepares it, and anyone with the link follows it, even without an account.
// The draw, the times, the tables and who goes through are all worked out in the database (docs/TOURNAMENTS.md): here
// they're only shown. They exist only in the real app.

export const FORMATS = ['league', 'knockout', 'groups'] as const
export type TournamentFormat = (typeof FORMATS)[number]

/**
 * draft: being prepared. asked: waiting for a Gestor to publish it. live: published, and results can be written.
 * finished: every match has a result. ended: its 6 months are over. stopped: a Gestor took it off the air.
 */
export type TournamentState = 'draft' | 'asked' | 'live' | 'finished' | 'ended' | 'cancelled' | 'stopped' | 'deleted'

export interface TournamentTeamVM {
  id: string
  name: string
  /** From 1. Null when there are no groups, or no draw yet. */
  group: number | null
  /** It left the tournament. */
  left: boolean
}

export interface TournamentMatchVM {
  id: string
  number: number
  stage: 'table' | 'knockout' | 'third'
  /** In a table, the round. In the knockout, how many teams are left: 2 is the final. */
  round: number
  group: number | null
  /** Null until it's known who plays. Then homeFrom says where they come from: "W7", "L7" or "1A". */
  home: string | null
  away: string | null
  homeFrom: string | null
  awayFrom: string | null
  startsAt: string
  pitch: number
  homeGoals: number | null
  awayGoals: number | null
  homePens: number | null
  awayPens: number | null
  noShow: 'home' | 'away' | null
  /** Goes back when saving, so that two people never write over each other without seeing it. */
  version: number
  /** When the referee tapped each step. Only while it's being played: a result takes them away. */
  startedAt?: string | null
  breakAt?: string | null
  secondAt?: string | null
}

/** How long a match takes. matchMinutes is the time played, without the break. All missing in a copy kept on this device since before M16. */
export interface MatchTimes {
  matchMinutes?: number
  /** 1 or 2. */
  parts?: number
  /** Between the two parts. */
  breakMinutes?: number
}

export interface TableRowVM {
  team: string
  group: number
  played: number
  won: number
  drawn: number
  lost: number
  goalsFor: number
  goalsAgainst: number
  points: number
  /** The same for teams that nothing separates. */
  place: number
}

/** Goals of one person in one match. Goals that nobody is written for, such as own goals, only show in the score. */
export interface ScorerVM {
  /** The match's number. */
  match: number
  side: 'home' | 'away'
  /** As someone wrote it. It can be just a shirt number. */
  name: string
  goals: number
}

/** What everyone may see. */
export interface TournamentVM extends MatchTimes {
  /** Of the public page. Null until it's published. */
  code: string | null
  name: string
  venue: string
  address: string
  startsOn: string
  format: TournamentFormat
  groupCount: number
  /** How many go through from each group. */
  through: number
  state: TournamentState
  /** Goes up with every change. */
  revision: number
  /** The last day of the 6 months. Null until it's published. */
  lastDay: string | null
  /** The first is for the first place. */
  prizes: string[]
  teams: TournamentTeamVM[]
  /** In the order they're scheduled. */
  matches: TournamentMatchVM[]
  table: TableRowVM[]
  /** Team ids by place, as soon as they're known. */
  podium: Partial<Record<string, string>>
  /** Null when the organiser keeps the names hidden. Missing in a copy kept on this device since before M14. */
  scorers?: ScorerVM[] | null
}

/** What showing a match takes: the whole tournament has it, and so does a card of everyone's list. */
export interface MatchesFrom extends MatchTimes, Pick<TournamentVM, 'format' | 'state' | 'scorers'> {
  teams: Pick<TournamentTeamVM, 'id' | 'name'>[]
}

/** now: being played these days. soon: still to come. over: ended in the last 30 days. */
export const PHASES = ['now', 'soon', 'over'] as const
export type TournamentPhase = (typeof PHASES)[number]

/** One in everyone's list (M17). It has only the teams, the matches and the scorers that its card shows. */
export interface ListedTournamentVM extends MatchesFrom {
  code: string
  name: string
  venue: string
  phase: TournamentPhase
  /** Of the first and the last match. */
  firstDay: string
  lastDay: string
  teamCount: number
  /** While it's on: the ones being played, the next two and the last three results. Once it's over: the final, if there is one. */
  matches: TournamentMatchVM[]
  /** The first three places, once it's over. Empty when a league ended level at the top. */
  podium: Partial<Record<string, string>>
  /** Whoever scored the most, up to three people level. Null with more than that, or when the names are hidden. */
  best: { team: string; name: string; goals: number }[] | null
}

export interface TournamentRequestVM {
  id: string
  places: number
  cents: number
  createdAt: string
}

/** How to play it, and when. */
export interface TournamentPlan {
  format: TournamentFormat
  /** A league: everyone meets once or twice. */
  legs: number
  groupCount: number
  through: number
  thirdPlace: boolean
  startsOn: string
  firstTime: string
  /** When the day's last match can start. */
  lastTime: string
  /** A round each week, instead of one day after the other. */
  weekly: boolean
  pitches: number
  matchMinutes: number
  parts?: number
  breakMinutes?: number
  gapMinutes: number
}

/** Someone who may write results, such as a referee. */
export interface HelperVM {
  id: string
  /** As the organiser wrote it. */
  name: string
  /** Of their link. Null once it was used. */
  code: string | null
  /** The name on the account that used it. */
  account: string | null
}

/** The same, for whoever organises it. A helper gets it too, without the invites, the other helpers or the money. */
export interface MyTournamentVM extends TournamentVM, TournamentPlan {
  id: string
  matchMinutes: number
  /** This and the next three are missing in a copy kept on this device since before M14, when only the organiser had one. */
  role?: 'organiser' | 'helper'
  /** Null while the organiser hasn't said. That counts as hidden. */
  scorersPublic?: boolean | null
  helpers?: HelperVM[]
  /** Whether it's on everyone's list. Null while the organiser hasn't said, which counts as no. Only for the organiser, and missing in a copy from before M17. */
  listed?: boolean | null
  /** Who wrote a result, by match, when it wasn't the organiser. */
  written?: Partial<Record<string, string>>
  drawn: boolean
  /** How many teams fit: what was paid or asked for, and 32 before that. */
  places: number
  request: TournamentRequestVM | null
  /** By team. */
  invites: Partial<Record<string, { code: string; acceptedBy: string | null; confirmed: boolean }>>
  /** Teams that nothing separates, where it matters who's ahead. */
  level: string[][]
  /** What each team pays the organiser, if they said. This and the next are only for the organiser, and missing in a copy from before M15. */
  entryCents?: number | null
  /** When each team was marked as paid. */
  paid?: Partial<Record<string, string>>
}

/** One of the teams I accepted the invite for. */
export interface MyEntryVM {
  id: string
  name: string
  left: boolean
  cents: number | null
  paid: boolean
  /** The 5aside team that gets its games. */
  team: { id: string; name: string } | null
}

/** One of mine: I organise it, I help with the results, or my team is in it. */
export interface TournamentSummary {
  id: string
  code: string | null
  name: string
  venue: string
  startsOn: string
  state: TournamentState
  mine: boolean
  /** Missing in a copy from before M14. */
  helper?: boolean
  teams: number
  /** The team I accepted the invite for. */
  team: string | null
  /** All the teams I accepted for. Missing in a copy from before M15. */
  entries?: MyEntryVM[]
}

export interface TournamentInviteVM {
  tournament: string
  venue: string
  address: string
  startsOn: string
  organiser: string
  team: string
  accepted: boolean
  /** left: the team is out. */
  state: TournamentState | 'left'
  code: string | null
  /** What a team pays the organiser, if they said. */
  entryCents?: number | null
}

/** What a helper's link shows. */
export interface HelperInviteVM {
  id: string
  tournament: string
  venue: string
  startsOn: string
  organiser: string
  state: TournamentState
  /** I already help with this one. */
  joined: boolean
  /** I'm the one who organises it. */
  mine: boolean
}

export interface TournamentDetails {
  name: string
  venue: string
  address: string
  startsOn: string
}

export interface TournamentResultInput {
  home: number
  away: number
  homePens: number | null
  awayPens: number | null
  noShow: 'home' | 'away' | null
  scorers: (Scorer & { side: 'home' | 'away' })[]
  version: number
}

export const MAX_HELPERS = 10
export const MAX_TEAMS = 32
export const MIN_PLACES = 10
export const MAX_PRIZES = 10
export const GROUP_COUNTS = [2, 4, 8]
export const THROUGH_COUNTS = [1, 2, 4]

/** The same as private.tournament_cents(): €10 for up to 10 teams, and €1 for every 2 after that. */
export const tournamentCents = (teams: number) => 1000 + 100 * Math.ceil((Math.max(teams, MIN_PLACES) - MIN_PLACES) / 2)

/** The places that can be paid for, from the fewest that fit these teams. */
export function placesFrom(teams: number): number[] {
  const first = Math.max(MIN_PLACES, teams + (teams % 2))
  return Array.from({ length: Math.max(0, (MAX_TEAMS - first) / 2 + 1) }, (_, i) => first + 2 * i)
}

/** The same as private.tournament_fits(): in groups, each has at least 3 teams, and someone goes out. */
export const fits = (format: TournamentFormat, teams: number, groupCount: number, through: number) => {
  const smallest = Math.floor(teams / groupCount)
  return teams >= 2 && teams <= MAX_TEAMS && (format !== 'groups' || (smallest >= 3 && through < smallest))
}

/** The most a team can pay to enter: €1000, as in the database. */
export const MAX_ENTRY = 100_000

/** Who has paid the organiser. A team that left counts only if it had. */
export function entryTotals({ teams, paid = {}, entryCents }: Pick<MyTournamentVM, 'teams' | 'paid' | 'entryCents'>) {
  const due = teams.filter((team) => !team.left || paid[team.id])
  const done = due.filter((team) => paid[team.id]).length
  return { teams: due.length, paid: done, cents: due.length * (entryCents ?? 0), paidCents: done * (entryCents ?? 0) }
}

const pairs = (teams: number) => (teams * (teams - 1)) / 2

/** How many matches it takes, before the draw. */
export function matchCount({ format, legs, groupCount, through, thirdPlace }: Pick<TournamentPlan, 'format' | 'legs' | 'groupCount' | 'through' | 'thirdPlace'>, teams: number): number {
  if (format === 'league') return pairs(teams) * legs
  const inGroups = format === 'groups' ? Array.from({ length: groupCount }, (_, i) => pairs(Math.floor((teams + groupCount - 1 - i) / groupCount))).reduce((sum, n) => sum + n, 0) : 0
  const left = format === 'groups' ? groupCount * through : teams
  // With 3 teams, one goes straight to the final, so there's nobody to play for the third place.
  return inGroups + left - 1 + (thirdPlace && left >= 4 ? 1 : 0)
}

export const isPlayed = (match: TournamentMatchVM) => match.homeGoals !== null

/** What the referee taps, in order. A result ends it at any point. The same as private.match_step(). */
export type MatchStep = 'waiting' | 'first' | 'break' | 'second' | 'over'

export const matchStep = (match: TournamentMatchVM): MatchStep =>
  isPlayed(match) ? 'over' : match.secondAt ? 'second' : match.breakAt ? 'break' : match.startedAt ? 'first' : 'waiting'

/** Being played now. Not in a tournament that was cancelled or taken off the air halfway through a match. */
export const isPlaying = ({ state }: Pick<TournamentVM, 'state'>, match: TournamentMatchVM) => state === 'live' && !isPlayed(match) && !!match.startedAt

/** It has a result or is being played, so the draw, the teams and the first day no longer change. */
export const hasBegun = (match: TournamentMatchVM) => isPlayed(match) || !!match.startedAt

/** How far a match being played has got, in seconds. The second part goes on from where the first should have ended, as on TV. */
export function matchClock(match: TournamentMatchVM, { matchMinutes = 0, parts = 1, breakMinutes = 0 }: MatchTimes, now: number) {
  const step = matchStep(match)
  const part = (matchMinutes * 60) / parts
  const [from, length] = step === 'second' ? [match.secondAt, part] : step === 'break' ? [match.breakAt, breakMinutes * 60] : [match.startedAt, part]
  // This device's clock may be a little behind the server's.
  const passed = Math.max(0, Math.floor((now - Date.parse(from ?? '')) / 1000) || 0)
  const before = step === 'second' ? part : 0
  /** late: how long ago this part, or the break, should have ended. Null while there's still time. */
  return { step, seconds: before + Math.min(passed, length), end: before + length, late: passed >= length ? passed - length : null }
}

/** Published and not over, so results can be written. */
export const isWritable = (state: TournamentState) => state === 'live' || state === 'finished'

/** Whoever helps only writes results. The rest is the organiser's. */
export const isHelper = ({ role }: Pick<MyTournamentVM, 'role'>) => role === 'helper'

/** Still being prepared, or running: anything can be changed that a result doesn't close. */
export const isOpenTournament = (state: TournamentState) => ['draft', 'asked', 'live', 'finished'].includes(state)

/** There's still something to play, or it's being prepared. */
export const isBeforeEnd = (state: TournamentState) => ['draft', 'asked', 'live'].includes(state)

/** Which team won, also on penalties. Null for a draw, or without a result. */
export function winnerOf(match: TournamentMatchVM): 'home' | 'away' | null {
  const difference = (match.homeGoals ?? 0) - (match.awayGoals ?? 0) || (match.homePens ?? 0) - (match.awayPens ?? 0)
  return difference === 0 ? null : difference > 0 ? 'home' : 'away'
}

export interface TopScorerVM {
  team: string
  name: string
  goals: number
  /** The same for people with the same goals. */
  place: number
}

/** Two ways of writing the same name in the same team are the same person, as in the database. */
export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Someone's goals in one match, for one team. */
export interface Scorer {
  name: string
  goals: number
}

export const goalsIn = (scorers: Scorer[]) => scorers.reduce((sum, s) => sum + s.goals, 0)

/** One more goal for someone, who may not be in the list yet. */
export function withGoal(scorers: Scorer[], name: string): Scorer[] {
  const known = scorers.some((s) => sameName(s.name, name))
  return known ? scorers.map((s) => (sameName(s.name, name) ? { ...s, goals: s.goals + 1 } : s)) : [...scorers, { name, goals: 1 }]
}

/** Who scored the most, in the whole tournament. */
export function topScorers({ scorers, matches }: Pick<TournamentVM, 'scorers' | 'matches'>): TopScorerVM[] {
  const teams = new Map(matches.map((m) => [m.number, m]))
  const people = new Map<string, Omit<TopScorerVM, 'place'>>()
  for (const { match, side, name, goals } of scorers ?? []) {
    const team = teams.get(match)?.[side]
    if (!team) continue
    const key = `${team} ${name.toLowerCase()}`
    const before = people.get(key)
    // Capitals come first, so of "rui" and "Rui" it shows "Rui".
    people.set(key, { team, name: before && before.name < name ? before.name : name, goals: goals + (before?.goals ?? 0) })
  }
  const sorted = [...people.values()].sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name, 'pt'))
  return sorted.map((person) => ({ ...person, place: 1 + sorted.findIndex((other) => other.goals === person.goals) }))
}

export const groupLetter = (group: number) => 'ABCDEFGH'[group - 1] ?? '?'

/** The groups there are: 1 for a league, none for a knockout or before the draw. */
export const groupsOf = (tournament: TournamentVM) => [...new Set(tournament.table.map((row) => row.group))].sort((a, b) => a - b)

/** The knockout, from the first round to the final, which brings the third place's match along. */
export function knockoutRounds(matches: TournamentMatchVM[]): { round: number; matches: TournamentMatchVM[] }[] {
  const knockout = matches.filter((m) => m.stage !== 'table')
  const rounds = [...new Set(knockout.map((m) => m.round))].sort((a, b) => b - a)
  return rounds.map((round) => ({ round, matches: knockout.filter((m) => m.round === round).sort((a, b) => Number(a.stage === 'third') - Number(b.stage === 'third') || a.number - b.number) }))
}

/** What was typed in the box: a team on each line, or separated by commas. */
export const teamNames = (text: string) =>
  text
    .split(/[\n,;]+/)
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean)

/** The code in a team's invite to a tournament that someone pasted, or null when it's something else. */
export const tournamentInviteIn = (text: string) => /\/torneio\/equipa\/([A-Za-z0-9]+)/.exec(text)?.[1] ?? null

export const tournamentLink = (code: string) => `${window.location.origin}${import.meta.env.BASE_URL}torneio/${code}`
export const teamInviteLink = (code: string) => `${window.location.origin}${import.meta.env.BASE_URL}torneio/equipa/${code}`
export const helperInviteLink = (code: string) => `${window.location.origin}${import.meta.env.BASE_URL}ajudar/${code}`
