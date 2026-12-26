import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { must, toError } from './live'
import type { PlanApi, TeamPlanVM } from './plan'
import { RefusedError } from './teams'

// The plan from the real database.

/** What team_plan() returns. */
interface PlanRow {
  team: { id: string; name: string }
  is_admin: boolean
  on: boolean
  free: boolean
  launch_day: string | null
  on_trial: boolean
  last_day: string | null
  packs: number
  places: number
  members: number
  pack_months: number | null
  packs_ahead: number
  payments:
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
        is_mine: boolean
        expense_id: string | null
      }[]
    | null
}

export const livePlan: PlanApi = {
  async getTeamPlan(teamId): Promise<TeamPlanVM> {
    const result = await supabase.rpc('team_plan', { p_team_id: teamId })
    // 22P02: the link has something that isn't an id at all.
    if (result.error?.code === '22P02') throw new RefusedError('not_member')
    const row = must(result) as unknown as PlanRow
    return {
      team: row.team,
      isAdmin: row.is_admin,
      on: row.on,
      free: row.free,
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
          isMine: p.is_mine,
          expenseId: p.expense_id,
        })) ?? null,
    }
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

  splitPayment: async (planPaymentId, userIds) => must(await supabase.rpc('record_plan_expense', { p_payment_id: planPaymentId, p_user_ids: userIds })),
}
