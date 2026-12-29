// Delivers alerts. The database decides everything (who, what, when, push or email: see the
// notifications migration) and calls this when something is due. This asks what, sends it, and says
// how it went. Only the database knows the key, so nobody else can set it off.

import { sendEmail } from './email.ts'
import { alertPath, alertText, type AlertPayload, type AlertType } from './messages.ts'
import { createVapidKeys, sendPush, type Device, type VapidKeys } from './push.ts'

interface Item {
  id: string
  type: AlertType
  event_id: string | null
  /** Missing until the polls migration (M4) is in the database. */
  poll_id?: string | null
  /** Missing until the payments migration (M5) is in the database. */
  expense_id?: string | null
  payload: AlertPayload
  /** Seconds until it's no longer worth delivering. */
  ttl: number
  devices: Device[]
  email: string | null
}

interface Result {
  id: string
  outcome: 'push' | 'email' | 'no_push' | 'retry' | 'failed'
  error?: string
  gone?: string[]
}

/** On the lock screen, these don't replace other alerts about the same game, only an older one of their kind. */
const OWN_PLACE: Partial<Record<AlertType, string>> = { players_missing: ':players', sides_confirmed: ':side', sides_outdated: ':sides' }

const secretKey: string = Object.values<string>(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'))[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

async function database<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: secretKey },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15_000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${name}: ${response.status} ${text}`)
  return (text ? JSON.parse(text) : null) as T
}

const claim = (key: string) => database<{ vapid_public: string | null; vapid_private: string | null; items: Item[] }>('claim_notifications', { p_key: key })

/** Not saying how it went would send everything again, so this one insists. */
async function finish(key: string, results: Result[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await database('finish_notifications', { p_key: key, p_results: results })
    } catch (error) {
      if (attempt === 4) throw error
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000))
    }
  }
}

async function deliver(item: Item, vapid: VapidKeys): Promise<Result> {
  const { id, type, event_id, poll_id, expense_id, devices, email } = item
  const text = alertText(type, item.payload) as ReturnType<typeof alertText> | undefined
  // The database may already know a newer kind of alert. That one can't stop the others.
  if (!text) return { id, outcome: 'failed', error: `unknown type: ${type}` }
  const { title, body } = text
  const plan_team = item.payload.team_id
  const challenge = item.payload.code
  const tournament = item.payload.tournament_id
  const path = alertPath(type, event_id, poll_id, expense_id, plan_team, challenge, tournament, item.payload.page)

  // Either an email or a notification, except for the plan and publishing a tournament: those go both ways. The email goes first, because
  // it's the one that can be tried again without arriving twice.
  let emailed: Result | undefined
  if (email) {
    const sent = await sendEmail(id, email, title, body, path, type === 'plan_requested' || type === 'tournament_requested' ? 'request' : plan_team ? 'plan' : type === 'tournament_published' ? 'tournament' : 'alert')
    emailed = sent.result === 'sent' ? { id, outcome: 'email' } : { id, outcome: sent.result === 'retry' ? 'retry' : 'failed', error: sent.error }
    if (devices.length === 0 || emailed.outcome === 'retry') return emailed
  }

  // A newer alert about the same game, poll or payment takes the older one's place on the lock screen.
  // Except what says something else: who's missing, which side someone is on, what each player answered, and each match of a tournament.
  const tag = `${event_id ?? poll_id ?? expense_id ?? plan_team ?? challenge ?? tournament ?? type}${OWN_PLACE[type] ?? (item.payload.invite || item.payload.match_id ? `:${item.payload.invite ?? item.payload.match_id}` : '')}`
  const urgent = !['event_created', 'poll_created', 'expense_created', 'tournament_matches'].includes(type)
  const send = (to: Device[]) => Promise.all(to.map((device) => sendPush(device, { title, body, path, tag }, { ttl: item.ttl, urgent }, vapid)))
  const sent = await send(devices)
  // The welcome message goes out the instant a device signs up, and Google may need some seconds to know it (15 in one of our tests).
  for (const seconds of type === 'push_on' ? [2, 4, 8, 15] : []) {
    const missed = devices.map((_, i) => i).filter((i) => sent[i]!.result === 'gone')
    if (missed.length === 0) break
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
    const again = await send(missed.map((i) => devices[i]!))
    missed.forEach((i, n) => (sent[i] = again[n]!))
  }
  const errors = sent.flatMap((s) => ('error' in s ? [s.error] : [])).join('; ') || undefined
  const gone = devices.filter((_, i) => sent[i]!.result === 'gone').map((d) => d.id)
  const got = (result: string) => sent.some((s) => s.result === result)
  // It counts as an email, because those are the ones with a daily limit.
  if (emailed?.outcome === 'email') return { ...emailed, error: errors, gone }
  // One device is enough. Trying the others again would buzz this one twice.
  return { id, outcome: got('sent') ? 'push' : got('retry') ? 'retry' : 'no_push', error: [emailed?.error, errors].filter(Boolean).join('; ') || undefined, gone }
}

Deno.serve(async (request) => {
  const key = request.headers.get('x-notifications-key') ?? ''
  if (request.method !== 'POST' || !/^[0-9a-f]{64}$/.test(key)) return new Response(null, { status: 401 })

  const start = Date.now()
  const counts: Record<string, number> = {}
  try {
    let batch = await claim(key)
    const vapid: VapidKeys = { publicKey: batch.vapid_public ?? '', privateKey: batch.vapid_private ?? '' }
    if (!batch.vapid_public) {
      const made = await createVapidKeys()
      const inUse = await database<string>('save_vapid_keys', { p_key: key, p_public: made.publicKey, p_private: made.privateKey })
      if (inUse !== made.publicKey) throw new Error('another call was making the key pair at the same time')
      Object.assign(vapid, made)
    }
    // Whatever is left after a minute is picked up by the next call.
    while (batch.items.length > 0 && Date.now() - start < 60_000) {
      const pushes = await Promise.all(batch.items.filter((item) => !item.email).map((item) => deliver(item, vapid)))
      const emails: Result[] = []
      // One at a time: the email service takes 10 a second, and the login codes use it too.
      for (const item of batch.items.filter((i) => i.email)) emails.push(await deliver(item, vapid))
      const results = [...pushes, ...emails]
      await finish(key, results)
      for (const { id, outcome, error } of results) {
        counts[outcome] = (counts[outcome] ?? 0) + 1
        if (error) console.error(id, outcome, error)
      }
      batch = await claim(key)
    }
    return Response.json(counts)
  } catch (error) {
    console.error(error)
    return Response.json({ error: String(error) }, { status: String(error).includes('42501') ? 401 : 500 })
  }
})
