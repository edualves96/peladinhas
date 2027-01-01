import type { PlanRequestVM, TeamPlanVM } from './plan'
import { planState } from './plan'
import type { TournamentFormat, TournamentRequestVM, TournamentState } from './tournaments'

// The Gestor dashboard: who runs the app sees its numbers, and activates or ends a team's plan by hand.
// It exists only in the real app. The rules are in docs/GESTOR.md, and the database is what enforces them.

export type ManagerRole = 'owner' | 'manager'

export interface ManagedTeam {
  plan: TeamPlanVM
  city: string
  createdAt: string
  admin: { name: string; email: string }
  request: PlanRequestVM | null
}

/** A tournament in the record: every one there ever was, also the ones that were deleted. */
export interface ManagedTournament {
  id: string
  name: string
  venue: string
  startsOn: string
  format: TournamentFormat
  state: TournamentState
  organiser: string
  /** Null when the account was closed since. */
  email: string | null
  createdAt: string
  publishedAt: string | null
  lastDay: string | null
  finishedAt: string | null
  deletedAt: string | null
  teams: number
  /** How many teams were paid for. Null until it's published. */
  places: number | null
  winner: string | null
  /** What's been received, without what went back. */
  cents: number
  request: TournamentRequestVM | null
}

export interface TournamentPayment {
  id: string
  payer: string
  places: number
  cents: number
  paidAt: string
  refundedAt: string | null
  refundedCents: number | null
}

export interface ManagedTournamentDetail extends ManagedTournament {
  address: string
  /** Of the public page. Null when there's none. */
  code: string | null
  teamNames: string[]
  played: number
  matches: number
  lastMatch: string | null
  payments: TournamentPayment[]
  log: LogEntry[]
}

export interface TournamentActivation {
  /** Made here, so that sending it twice counts once. */
  id: string
  tournamentId: string
  places: number
  cents: number
  note: string
  requestId: string | null
}

export interface LogEntry {
  id: string
  at: string
  manager: string
  action:
    | 'activated'
    | 'freed'
    | 'ended'
    | 'refunded'
    | 'dismissed'
    | 'manager_added'
    | 'manager_removed'
    | 'tournament_activated'
    | 'tournament_more'
    | 'tournament_refunded'
    | 'tournament_dismissed'
    | 'tournament_stopped'
    | 'tournament_resumed'
    | 'external_added'
    | 'external_changed'
    | 'external_removed'
    | 'coach_everyone'
    | 'coach_gestores'
    | 'coach_off'
  /** Null when the team was closed since, and then there's still its name. */
  teamId: string | null
  team: string | null
  months: number | null
  packs: number | null
  cents: number | null
  note: string | null
  /** Who was added or taken out. */
  person: string | null
  /** Null for one played outside 5aside, and then there's still its name. */
  tournamentId: string | null
  tournament: string | null
  /** For how many teams. */
  places: number | null
}

export interface ManagedTeamDetail extends ManagedTeam {
  /** Whether the plan already counts. A team that's free for good can't tell by its plan. */
  launched: boolean
  log: LogEntry[]
}

export interface Manager {
  id: string
  name: string
  email: string
  isOwner: boolean
}

// ---------- The Coach ----------

/** everyone: who has an account. gestores: only these, to try it. off: nobody sees it. */
export const COACH_STATES = ['everyone', 'gestores', 'off'] as const
export type CoachState = (typeof COACH_STATES)[number]

/** Money is in millionths of a dollar, which is how the AI is charged. */
export interface CoachRecord {
  state: CoachState
  monthLimit: number
  dailyMessages: number
  /** This month's first day. */
  month: string
  /** How many people wrote this month. */
  people: number
  /** The latest first. Without the ones when nobody wrote. */
  months: { month: string; spent: number; messages: number }[]
}

export interface CoachMessage {
  id: string
  at: string
  question: string
  answer: string
  /** As it was shown, without ids. */
  card: Record<string, unknown> | null
  result: 'answered' | 'refused' | 'failed'
  cost: number
}

/** It doesn't say who wrote it: the database doesn't tell. */
export interface CoachChat {
  id: string
  lastAt: string
  cost: number
  messages: CoachMessage[]
}

/** How many conversations come at a time. */
export const CHATS = 20

/** "$0,0008", "$0,015" or "$1,24": a message costs less than a cent, and would look free. */
export function dollars(millionths: number): string {
  const value = millionths / 1_000_000
  if (Number.isInteger(value)) return `$${value}`
  return `$${(value < 0.1 ? value.toFixed(4).replace(/0{1,2}$/, '') : value.toFixed(2)).replace('.', ',')}`
}

/** What can be counted week by week. Money is in cents. */
export type Metric = 'teams' | 'people' | 'games' | 'answers' | 'polls' | 'pitches' | 'invites' | 'sent' | 'failed' | 'by_hand' | 'stripe' | 'refunded' | 'tournaments' | 'published' | 'finished' | 'tournament_money' | 'tournament_refunded'

export interface Stats {
  launched: boolean
  /** Null while no day was chosen. */
  launchDay: string | null
  online: boolean
  totals: Partial<Record<Metric, { total: number; week: number; month: number }>>
  /** Twelve, each from a Monday. The last one is this week. */
  weeks: { week: string; counts: Partial<Record<Metric, number>> }[]
  plans: { free: number; trial: number; paid: number; paused: number }
  activeTeams: number
  activePeople: { week: number; month: number }
  phones: { devices: number; people: number }
}

export interface Activation {
  /** Made here, so that sending it twice counts once. */
  id: string
  teamId: string
  months: number
  packs: number
  free: boolean
  cents: number
  note: string
  /** The request on screen. If someone else settled it meanwhile, the database refuses. */
  requestId: string | null
}

export type TeamFilter = 'all' | 'asking' | 'trial' | 'paid' | 'paused' | 'free'

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** By team, city, or the admin's name or email. */
export function findTeams(teams: ManagedTeam[], search: string, filter: TeamFilter, now = new Date()): ManagedTeam[] {
  const words = plain(search).split(/\s+/).filter(Boolean)
  return teams.filter((team) => {
    const state = planState(team.plan, now)
    const text = plain([team.plan.team.name, team.city, team.admin.name, team.admin.email].join(' '))
    const fits = filter === 'all' || (filter === 'asking' ? team.request !== null : filter === 'paused' ? state === 'paused' || state === 'ended' : filter === state)
    return fits && words.every((word) => text.includes(word))
  })
}

export type TournamentFilter = 'all' | 'asking' | 'preparing' | 'on' | 'over'

const TOURNAMENT_STATES: Record<Exclude<TournamentFilter, 'all'>, TournamentState[]> = {
  asking: [], // by the request: a published one can ask for more places
  preparing: ['draft', 'asked'],
  on: ['live'],
  over: ['finished', 'ended', 'cancelled', 'stopped', 'deleted'],
}

/** By name, place, or the organiser's name or email. */
export function findTournaments(tournaments: ManagedTournament[], search: string, filter: TournamentFilter): ManagedTournament[] {
  const words = plain(search).split(/\s+/).filter(Boolean)
  return tournaments.filter((x) => {
    const text = plain([x.name, x.venue, x.organiser, x.email ?? ''].join(' '))
    const fits = filter === 'all' || (filter === 'asking' ? x.request !== null : TOURNAMENT_STATES[filter].includes(x.state))
    return fits && words.every((word) => text.includes(word))
  })
}

/** The height of a chart: a round number just above the highest week. */
export function niceTop(highest: number): number {
  if (highest <= 4) return 4 // or one team in a week would fill the chart
  const size = 10 ** Math.floor(Math.log10(highest))
  return [1, 2, 4, 5, 8, 10].map((n) => n * size).find((n) => n >= highest)!
}
