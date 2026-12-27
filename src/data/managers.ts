import type { PlanRequestVM, TeamPlanVM } from './plan'
import { planState } from './plan'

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

export interface LogEntry {
  id: string
  at: string
  manager: string
  action: 'activated' | 'freed' | 'ended' | 'refunded' | 'dismissed' | 'manager_added' | 'manager_removed'
  /** Null when the team was closed since, and then there's still its name. */
  teamId: string | null
  team: string | null
  months: number | null
  packs: number | null
  cents: number | null
  note: string | null
  /** Who was added or taken out. */
  person: string | null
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

/** What can be counted week by week. Money is in cents. */
export type Metric = 'teams' | 'people' | 'games' | 'answers' | 'polls' | 'pitches' | 'invites' | 'sent' | 'failed' | 'by_hand' | 'stripe' | 'refunded'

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

/** The height of a chart: a round number just above the highest week. */
export function niceTop(highest: number): number {
  if (highest <= 4) return 4 // or one team in a week would fill the chart
  const size = 10 ** Math.floor(Math.log10(highest))
  return [1, 2, 4, 5, 8, 10].map((n) => n * size).find((n) => n >= highest)!
}
