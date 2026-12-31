import { dateValue } from '@/lib/format'

// What a team pays for the app, and how long it lasts. As with the rest, two sources implement it: the real
// database (livePlan.ts) and the demo (demo.ts). The database decides who has paid and what a paused team can't do.
// What's here works the same out from the dates saved on the device, so the screens are right without signal too.
//
// Days are whole ones in Portugal, as "2027-02-16".

/** After the last day everything still works for these many. Then the team is paused. */
export const EXTRA_DAYS = 3
export const TRIAL_DAYS = 15
export const MONTH_CENTS = 1000
/** For each month of 5 extra places. */
export const PACK_CENTS = 300
export const PLACES_PER_PACK = 5
/** In every team, before any pack. The same as private.member_limit(). */
export const BASE_PLACES = 15
export const MAX_PACKS = 3
export const MAX_MONTHS = 12

export interface PlanPaymentVM {
  id: string
  paidAt: string
  /** Zero when it was only for extra places. */
  months: number
  packs: number
  cents: number
  /** What it covers. Null when it was given back before it started. */
  fromDay: string | null
  toDay: string | null
  /** What was given back, if anything was. */
  refundedCents: number | null
  payer: string
  isMine: boolean
  /** A Gestor activated it, instead of Stripe. */
  byHand: boolean
  /** Once it's split across the team. */
  expenseId: string | null
}

/** What the admin asked the Gestores for, while they haven't settled it. */
export interface PlanRequestVM {
  id: string
  months: number
  packs: number
  cents: number
  askedAt: string
}

export interface TeamPlanVM {
  team: { id: string; name: string }
  isAdmin: boolean
  /** False until launch day, and for a team that never pays. */
  on: boolean
  free: boolean
  /** Whether it can be paid online. When it can't, the admin asks for it instead. */
  online: boolean
  /** While it's still to come. */
  launchDay: string | null
  onTrial: boolean
  /** The last one with a trial or a payment. Null when there never was one. */
  lastDay: string | null
  /** Packs of 5 extra places it has now. */
  packs: number
  places: number
  members: number
  /** How many months a pack bought now would cost, to last until the end of what's paid. Null when nothing is paid yet. */
  packMonths: number | null
  /** Packs already paid for from today on. */
  packsAhead: number
  /** The latest first. Null for anyone but the admin. */
  payments: PlanPaymentVM[] | null
  /** Also only for the admin. */
  request: PlanRequestVM | null
}

export interface PlanInput {
  months: number
  packs: number
  /** They asked for it to start right away. */
  consent: boolean
}

export interface PlanApi {
  getTeamPlan(teamId: string): Promise<TeamPlanVM>
  /** What a new team of mine would start with. */
  getNewTeamPlan(): Promise<'off' | 'trial' | 'no_trial'>
  /** The address of the payment page. In the demo there's none: it's paid at once, and this is the payment. */
  startPayment(teamId: string, input: PlanInput): Promise<{ page: string } | { paid: string }>
  /** Where it can't be paid online. Asking again takes the place of what was asked before. */
  requestPlan(teamId: string, input: PlanInput): Promise<void>
  /** Returns the payment it becomes in Pagamentos. */
  splitPayment(planPaymentId: string, userIds: string[]): Promise<string>
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** The same day, months later. When that month is shorter, its last day, as Postgres does. */
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const lastOfMonth = new Date(Date.UTC(year, month + months, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, lastOfMonth))).toISOString().slice(0, 10)
}

/** ended: the days are over, and the 3 extra ones aren't. */
export type PlanState = 'off' | 'free' | 'trial' | 'paid' | 'ended' | 'paused'

export function planState({ on, free, onTrial, lastDay }: TeamPlanVM, now = new Date()): PlanState {
  if (free) return 'free'
  if (!on) return 'off'
  const today = dateValue(now)
  if (!lastDay || today > addDays(lastDay, EXTRA_DAYS)) return 'paused'
  if (today > lastDay) return 'ended'
  return onTrial ? 'trial' : 'paid'
}

/** A game on a day the team doesn't have. One from before the pause goes on as usual. */
export const isGamePaused = (plan: TeamPlanVM | undefined, startsAt: string, now = new Date()) =>
  !!plan && planState(plan, now) === 'paused' && (!plan.lastDay || dateValue(startsAt) > addDays(plan.lastDay, EXTRA_DAYS))

/** Days until the last one. Zero on that day. */
export const daysLeft = (lastDay: string, now = new Date()) => Math.round((Date.parse(lastDay) - Date.parse(dateValue(now))) / 86_400_000)

/** The price, only to show it: the one that counts is private.plan_cents() in the database. */
export const planCents = (months: number, packs: number, packMonths = 0) =>
  months > 0 ? months * (MONTH_CENTS + packs * PACK_CENTS) : packMonths * packs * PACK_CENTS

/** What new months would cover. In the 3 extra days they go on from the last day; once paused, they start today. The same as private.plan_periods(). */
export function newMonths(lastDay: string | null, months: number, today = dateValue(new Date())): { from: string; to: string } {
  const from = !lastDay || today > addDays(lastDay, EXTRA_DAYS) ? today : addDays(lastDay, 1)
  const [a, b] = [addDays(addMonths(from, months), -1), addMonths(addDays(from, -1), months)]
  return { from, to: a > b ? a : b }
}
