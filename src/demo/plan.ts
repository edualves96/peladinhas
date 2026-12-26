import { addDays, addMonths, newMonths, PLACES_PER_PACK } from '@/data/plan'
import { dateValue } from '@/lib/format'
import type { DemoDb, DemoPlanPayment, DemoTeam } from './types'

// Demo build only: the days and places a team has, from its trial and its pretend payments. A shorter version of
// plan_periods() and plan_of() in the database: in the demo nothing is given back, and paying always works.

export interface DemoPeriod {
  payment: DemoPlanPayment
  from: string
  to: string
  /** Extra places bought in the free days are there at once. */
  placesFrom: string
}

export function planPeriods(db: DemoDb, team: DemoTeam): { periods: DemoPeriod[]; trialDay: string; lastDay: string } {
  const trialDay = dateValue(team.trial_ends_at)
  let lastDay = trialDay
  const periods: DemoPeriod[] = []
  for (const payment of (db.plan_payments ?? []).filter((p) => p.team_id === team.id)) {
    const day = dateValue(payment.paid_at)
    if (payment.months === 0) {
      periods.push({ payment, from: day, to: lastDay, placesFrom: day })
      continue
    }
    const { from, to } = newMonths(lastDay, payment.months, day)
    periods.push({ payment, from, to, placesFrom: lastDay === trialDay && day < from ? day : from })
    lastDay = to
  }
  return { periods, trialDay, lastDay }
}

/** Months a pack bought today would cost, to last until the end of what's paid. */
export function packMonths(db: DemoDb, team: DemoTeam, today: string): number | null {
  const { periods, trialDay, lastDay } = planPeriods(db, team)
  if (periods.length === 0 || lastDay < today) return null
  const from = today > trialDay ? today : addDays(trialDay, 1)
  let months = 1
  while (addMonths(from, months) <= lastDay) months++
  return months
}

const sum = (list: DemoPeriod[]) => list.reduce((n, p) => n + p.payment.packs, 0)

export const packsNow = (db: DemoDb, team: DemoTeam, today: string) => sum(planPeriods(db, team).periods.filter((p) => p.placesFrom <= today && today <= p.to))

export function packsAhead(db: DemoDb, team: DemoTeam, today: string): number {
  const ahead = planPeriods(db, team).periods.filter((p) => p.to >= today)
  return Math.max(0, ...ahead.filter((p) => p.payment.months > 0).map((p) => p.payment.packs)) + sum(ahead.filter((p) => p.payment.months === 0))
}

export const placesOf = (db: DemoDb, team: DemoTeam, now: Date) => team.max_members + PLACES_PER_PACK * packsNow(db, team, dateValue(now))
