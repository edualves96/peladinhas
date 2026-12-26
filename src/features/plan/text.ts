import type { TFunction } from 'i18next'
import { PLACES_PER_PACK } from '@/data/plan'
import { dayOfMonth, monthShort, year } from '@/lib/format'

/** "16 fev", or "16 fev 2028" when it's another year. */
export function planDay(day: string, now = new Date()): string {
  const noon = `${day}T12:00:00Z`
  return [dayOfMonth(noon), monthShort(noon).toLowerCase(), year(noon) !== year(now) && year(noon)].filter(Boolean).join(' ')
}

/** "3 meses, +5 lugares" */
export const planText = (t: TFunction, { months, packs }: { months: number; packs: number }) =>
  [months > 0 && t('plan.months', { count: months }), packs > 0 && t('plan.extraPlaces', { count: packs * PLACES_PER_PACK })].filter(Boolean).join(', ')
