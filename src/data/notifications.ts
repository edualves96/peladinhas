import { supabase } from '@/lib/supabase'
import { alertPath, alertText, type AlertPayload, type AlertType } from '../../supabase/functions/send-notifications/messages'
import { done, must } from './live'
import type { Reminder } from './polls'

// The bell: my alerts from the real database. The demo has none, so nothing here is used there.
// The words come from the same file the push messages and emails use.

export interface AlertVM {
  id: string
  type: AlertType
  /** The game, the poll or the payment it's about, if any. */
  eventId: string | null
  pollId: string | null
  expenseId: string | null
  /** The team, when it's about its plan. */
  planTeamId?: string
  /** The code of a challenge from another team. */
  challenge?: string
  tournament?: string
  /** The code of the tournament's public page, when that's what it opens. */
  page?: string
  title: string
  body: string
  path: string
  createdAt: string
  unread: boolean
}

export async function getAlerts(): Promise<AlertVM[]> {
  const rows = must(await supabase.from('notifications').select('id, type, event_id, poll_id, expense_id, payload, created_at, read_at').order('created_at', { ascending: false }).limit(50))
  return rows.flatMap((row) => {
    const type = row.type as AlertType
    const payload = row.payload as AlertPayload
    const text = alertText(type, payload)
    // An app that hasn't updated yet may not know a newer kind of alert.
    if (!text) return []
    const about = { eventId: row.event_id, pollId: row.poll_id, expenseId: row.expense_id, planTeamId: payload.team_id, challenge: payload.code, tournament: payload.tournament_id, page: payload.page }
    return [{ id: row.id, type, ...about, ...text, path: alertPath(type, row.event_id, row.poll_id, row.expense_id, payload.team_id, payload.code, payload.tournament_id, payload.page), createdAt: row.created_at, unread: row.read_at === null }]
  })
}

/** What a screen shows, and so which alerts opening it marks as read: one game, poll, payment, team's plan, challenge or tournament, or everything. */
export type AlertsAbout = { gameId: string } | { pollId: string } | { paymentId: string } | { planTeamId: string } | { challenge: string } | { tournament: string } | 'all'

export const isAbout = (alert: AlertVM, about: AlertsAbout) =>
  about === 'all' ||
  ('gameId' in about
    ? alert.eventId === about.gameId
    : 'pollId' in about
      ? alert.pollId === about.pollId
      : 'paymentId' in about
        ? alert.expenseId === about.paymentId
        : 'challenge' in about
          ? alert.challenge === about.challenge
          : 'tournament' in about
            ? alert.tournament === about.tournament
            : alert.planTeamId === about.planTeamId)

export async function markAlertsRead(about: AlertsAbout) {
  if (about === 'all') return done(await supabase.rpc('read_notifications', {}))
  if ('gameId' in about) return done(await supabase.rpc('read_notifications', { p_event_id: about.gameId }))
  if ('pollId' in about) return done(await supabase.rpc('read_poll_notifications', { p_poll_id: about.pollId }))
  if ('challenge' in about) return done(await supabase.rpc('read_challenge_notifications', { p_code: about.challenge }))
  if ('tournament' in about) return done(await supabase.rpc('read_tournament_notifications', { p_id: about.tournament }))
  if ('planTeamId' in about) return done(await supabase.rpc('read_plan_notifications', { p_team_id: about.planTeamId }))
  done(await supabase.rpc('read_expense_notifications', { p_expense_id: about.paymentId }))
}

/** "Lembrar". */
export async function remindGame(gameId: string): Promise<Reminder> {
  const [sent] = must(await supabase.rpc('remind_event', { p_event_id: gameId }))
  if (!sent) throw new Error('remind_event returned nothing')
  return { people: sent.people, withoutPush: sent.without_push, sendsAt: sent.sends_at }
}

export async function saveEmailAlerts(userId: string, on: boolean) {
  done(await supabase.from('profiles').update({ email_alerts: on }).eq('id', userId))
}
