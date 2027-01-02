import { initials } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { GameKind } from './games'
import { done, me, must, pickTeam, secondsSince } from './live'
import { GIVE_UP_AFTER_MS } from './outbox'
import { byMeName, latestFirst, UNPAID_FOR_MS, type MoneyApi, type PaymentVM, type ShareStatus } from './money'
import { RefusedError, roleOf } from './teams'

// The pitch money from the real database, and the plan's once it's split.

const selectPayments = () =>
  supabase.from('expenses').select(`id, team_id, total_cents, paid_by, payer_name, created_by, reminded_at, plan_months, plan_packs, plan_paid_at,
    events(id, kind, starts_at, venues(name), event_guests(user_id)), expense_shares(id, user_id, name, plays, guests, amount_cents, status)`)
type PaymentRow = NonNullable<Awaited<ReturnType<typeof selectPayments>>['data']>[number]

const selectMemberIds = (teamId: string) => supabase.from('team_members').select('user_id').eq('team_id', teamId)

function toPayment(row: PaymentRow, members: { user_id: string }[], userId: string): PaymentVM {
  const inTeam = (id: string | null) => members.some((m) => m.user_id === id)
  return {
    id: row.id,
    game: row.events && { id: row.events.id, kind: row.events.kind as GameKind, startsAt: row.events.starts_at, venue: row.events.venues.name },
    plan: row.plan_paid_at === null ? null : { months: row.plan_months ?? 0, packs: row.plan_packs ?? 0, paidAt: row.plan_paid_at },
    totalCents: row.total_cents,
    payer: { id: row.paid_by, name: row.payer_name, isMe: row.paid_by === userId, inTeam: inTeam(row.paid_by) },
    recordedByMe: row.created_by === userId,
    remindedAt: row.reminded_at,
    shares: row.expense_shares
      .map((s) => ({
        id: s.id,
        userId: s.user_id,
        name: s.name,
        initials: initials(s.name),
        isMe: s.user_id === userId,
        isPayer: s.user_id !== null && s.user_id === row.paid_by,
        inTeam: inTeam(s.user_id),
        found: !inTeam(s.user_id) && !!row.events?.event_guests.some((g) => g.user_id !== null && g.user_id === s.user_id),
        plays: s.plays,
        guests: s.guests,
        amountCents: s.amount_cents,
        status: s.status as ShareStatus,
      }))
      .sort(byMeName),
  }
}

export const liveMoney: MoneyApi = {
  async getPayments(teamId) {
    const userId = me()
    const team = await pickTeam(teamId)
    const now = Date.now()
    const [members, payments, games] = await Promise.all([
      selectMemberIds(team.id),
      selectPayments().eq('team_id', team.id).order('created_at', { ascending: false }).limit(100),
      supabase
        .from('events')
        .select('id, kind, starts_at, cost_cents, venues(name), expenses(id)')
        .eq('team_id', team.id)
        .eq('status', 'scheduled')
        .lte('starts_at', new Date(now).toISOString())
        .gt('starts_at', new Date(now - UNPAID_FOR_MS).toISOString())
        .order('starts_at', { ascending: false }),
    ])
    const memberRows = must(members)
    return {
      team: { id: team.id, name: team.name },
      role: roleOf(team, userId),
      payments: must(payments).map((row) => toPayment(row, memberRows, userId)).sort(latestFirst),
      unpaid: must(games)
        .filter((g) => g.expenses.length === 0)
        .map((g) => ({ id: g.id, kind: g.kind as GameKind, startsAt: g.starts_at, venue: g.venues.name, costCents: g.cost_cents })),
    }
  },

  async getPayment(paymentId) {
    const userId = me()
    const result = await selectPayments().eq('id', paymentId).maybeSingle()
    // 22P02: the link has something that isn't an id at all.
    if (result.error && result.error.code !== '22P02') done(result)
    const row = result.data
    if (!row) throw new RefusedError('expense_not_found')
    const [team, members] = await Promise.all([
      supabase.from('teams').select('id, name, admin_id, captain_id').eq('id', row.team_id).single(),
      selectMemberIds(row.team_id),
    ])
    const teamRow = must(team)
    return { team: { id: teamRow.id, name: teamRow.name }, role: roleOf(teamRow, userId), payment: toPayment(row, must(members), userId) }
  },

  record: async (gameId, input) =>
    must(
      await supabase.rpc('record_expense', {
        p_event_id: gameId,
        p_paid_by: input.payerId,
        p_total_cents: input.totalCents,
        p_people: input.people.map((p) => ({ user_id: p.userId, plays: p.plays, guests: p.guests })),
      }),
    ),
  remove: async (paymentId) => done(await supabase.rpc('delete_expense', { p_expense_id: paymentId })),

  async claim(paymentId, paid, tappedAt) {
    const claim = { p_expense_id: paymentId, p_paid: paid, p_age_seconds: await secondsSince(tappedAt) }
    return must(await supabase.rpc('claim_share', claim).abortSignal(AbortSignal.timeout(GIVE_UP_AFTER_MS))) as ShareStatus
  },

  settle: async (shareId, action) => done(await supabase.rpc('settle_share', { p_share_id: shareId, p_action: action })),

  async remind(paymentId) {
    const [sent] = must(await supabase.rpc('remind_expense', { p_expense_id: paymentId }))
    if (!sent) throw new Error('remind_expense returned nothing')
    return { people: sent.people, withoutPush: sent.without_push, sendsAt: sent.sends_at }
  },
}
