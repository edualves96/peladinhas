import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { done, must, toError } from './live'
import type { PlanApi, PlanRequestVM, TeamPlanVM } from './plan'
import { RefusedError } from './teams'

// The plan from the real database.

export interface RequestRow {
  id: string
  months: number
  packs: number
  cents: number
  asked_at: string
}

/** What team_plan() returns. A Gestor gets the same from manager_teams(), without what only the team may see. */
export interface PlanRow {
  team: { id: string; name: string }
  is_admin?: boolean
  on: boolean
  free: boolean
  online: boolean
  launch_day: string | null
  on_trial: boolean
  last_day: string | null
  packs: number
  places: number
  members: number
  pack_months: number | null
  packs_ahead: number
  request?: RequestRow | null
  payments?:
    | {
        id: string
        paid_at: string
        months: number
        packs: number
        cents: number
        from_day: string | null
        to_day: string | null
        refunded_cents: number | null
        payer: string
        by_hand: boolean
        is_mine?: boolean
        expense_id?: string | null
      }[]
    | null
}

export const toRequest = (row: RequestRow): PlanRequestVM => ({ id: row.id, months: row.months, packs: row.packs, cents: row.cents, askedAt: row.asked_at })

export const toPlan = (row: PlanRow): TeamPlanVM => ({
  team: row.team,
  isAdmin: row.is_admin ?? false,
  on: row.on,
  free: row.free,
  online: row.online,
  launchDay: row.launch_day,
  onTrial: row.on_trial,
  lastDay: row.last_day,
  packs: row.packs,
  places: row.places,
  members: row.members,
  packMonths: row.pack_months,
  packsAhead: row.packs_ahead,
  payments:
    row.payments?.map((p) => ({
      id: p.id,
      paidAt: p.paid_at,
      months: p.months,
      packs: p.packs,
      cents: p.cents,
      fromDay: p.from_day,
      toDay: p.to_day,
      refundedCents: p.refunded_cents,
      payer: p.payer,
      isMine: p.is_mine ?? false,
      byHand: p.by_hand,
      expenseId: p.expense_id ?? null,
    })) ?? null,
  request: row.request ? toRequest(row.request) : null,
})

export const livePlan: PlanApi = {
  async getTeamPlan(teamId): Promise<TeamPlanVM> {
    const result = await supabase.rpc('team_plan', { p_team_id: teamId })
    // 22P02: the link has something that isn't an id at all.
    if (result.error?.code === '22P02') throw new RefusedError('not_member')
    return toPlan(must(result) as unknown as PlanRow)
  },

  getNewTeamPlan: async () => must(await supabase.rpc('new_team_plan')) as 'off' | 'trial' | 'no_trial',

  async startPayment(teamId, { months, packs, consent }) {
    const { data, error } = await supabase.functions.invoke<{ url: string }>('start-payment', { body: { team_id: teamId, months, packs, consent }, timeout: 40_000 })
    if (error) {
      const answer = error instanceof FunctionsHttpError ? ((await (error.context as Response).json().catch(() => null)) as { error?: string; code?: string } | null) : null
      throw toError({ code: answer?.code, message: answer?.error ?? String(error) })
    }
    if (!data?.url) throw new Error('start-payment returned nothing')
    return { page: data.url }
  },

  requestPlan: async (teamId, { months, packs, consent }) =>
    done(await supabase.rpc('request_plan', { p_team_id: teamId, p_months: months, p_packs: packs, p_consent: consent })),

  splitPayment: async (planPaymentId, userIds) => must(await supabase.rpc('record_plan_expense', { p_payment_id: planPaymentId, p_user_ids: userIds })),
}
