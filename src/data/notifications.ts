import { supabase } from '@/lib/supabase'
import { alertPath, alertText, type AlertPayload, type AlertType } from '../../supabase/functions/send-notifications/messages'
import { done, must } from './live'

// The bell: my alerts from the real database. The demo has none, so nothing here is used there.
// The words come from the same file the push messages and emails use.

export interface AlertVM {
  id: string
  type: AlertType
  /** The game it's about, if any. */
  eventId: string | null
  title: string
  body: string
  path: string
  createdAt: string
  unread: boolean
}

export async function getAlerts(): Promise<AlertVM[]> {
  const rows = must(await supabase.from('notifications').select('id, type, event_id, payload, created_at, read_at').order('created_at', { ascending: false }).limit(50))
  return rows.flatMap((row) => {
    const type = row.type as AlertType
    const text = alertText(type, row.payload as AlertPayload)
    // An app that hasn't updated yet may not know a newer kind of alert.
    if (!text) return []
    return [{ id: row.id, type, eventId: row.event_id, ...text, path: alertPath(row.event_id), createdAt: row.created_at, unread: row.read_at === null }]
  })
}

/** Those about one game, or all of them. */
export const markAlertsRead = async (gameId: string | null) => done(await supabase.rpc('read_notifications', gameId ? { p_event_id: gameId } : {}))

export interface Reminder {
  people: number
  /** Those who will only see it when they open the app. */
  withoutPush: number
  /** At night it waits for the morning. */
  sendsAt: string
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
