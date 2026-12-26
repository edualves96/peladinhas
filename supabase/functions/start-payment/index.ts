// "Pagar" in the app: opens Stripe's page for a team's plan. The database checks who's asking (with their own
// login) and sets the price. Nothing here adds any time to the team: only Stripe's message does (stripe-webhook).

interface Payment {
  id: string
  team_id: string
  team: string
  months: number
  packs: number
  cents: number
  created_at: string
  /** Already open, when they ask for the same again within half an hour. */
  url: string | null
}

const appUrl = Deno.env.get('APP_URL') ?? 'https://5aside.site'
// On this computer this is scripts/pretend-stripe.mjs.
const stripeUrl = Deno.env.get('STRIPE_API_URL') ?? 'https://api.stripe.com'

const firstKey = (name: string): string | undefined => Object.values<string>(JSON.parse(Deno.env.get(name) ?? '{}'))[0]
const publicKey = firstKey('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')!
const secretKey = firstKey('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const database = (name: string, args: Record<string, unknown>, headers: Record<string, string>) =>
  fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15_000),
  })

/** "3 meses, +5 lugares" */
function whatFor({ months, packs }: Payment) {
  const time = months > 0 && `${months} ${months === 1 ? 'mês' : 'meses'}`
  const places = packs > 0 && `+${packs * 5} lugares`
  return [time, places].filter(Boolean).join(', ')
}

async function openPage(payment: Payment, stripeKey: string): Promise<{ id: string; url: string }> {
  const back = `${appUrl}/plano/${payment.team_id}`
  const form = new URLSearchParams({
    mode: 'payment',
    'payment_method_types[0]': 'card',
    'payment_method_types[1]': 'mb_way',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(payment.cents),
    'line_items[0][price_data][product_data][name]': `5aside: ${whatFor(payment)}`,
    'line_items[0][price_data][product_data][description]': `Equipa ${payment.team}`,
    client_reference_id: payment.id,
    'payment_intent_data[description]': `5aside: ${whatFor(payment)} · ${payment.team}`,
    // For the invoice, which has to have it when the customer asks.
    'custom_fields[0][key]': 'nif',
    'custom_fields[0][type]': 'numeric',
    'custom_fields[0][label][type]': 'custom',
    'custom_fields[0][label][custom]': 'NIF, se quiseres na fatura',
    'custom_fields[0][numeric][minimum_length]': '9',
    'custom_fields[0][numeric][maximum_length]': '9',
    'custom_fields[0][optional]': 'true',
    locale: 'pt',
    // From the payment and not from now: asking again has to send exactly the same, or Stripe refuses it.
    expires_at: String(Math.floor(new Date(payment.created_at).getTime() / 1000) + 65 * 60),
    success_url: `${back}?pagamento=${payment.id}`,
    cancel_url: back,
  })
  const response = await fetch(`${stripeUrl}/v1/checkout/sessions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${stripeKey}`, 'idempotency-key': payment.id },
    body: form,
    signal: AbortSignal.timeout(20_000),
  })
  const reply = await response.json()
  if (!response.ok) throw new Error(`stripe: ${response.status} ${reply?.error?.message}`)
  return { id: reply.id, url: reply.url }
}

Deno.serve(async (request) => {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': request.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type',
    'access-control-allow-methods': 'POST',
  }
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const login = request.headers.get('authorization')
  if (request.method !== 'POST' || !login) return reply(401, { error: 'not_signed_in' })
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')
  if (!stripeKey) {
    console.error('STRIPE_SECRET_KEY is not set')
    return reply(503, { error: 'payments_unavailable' })
  }

  try {
    const { team_id, months, packs, consent } = await request.json().catch(() => ({}))
    const asked = await database('start_plan_payment', { p_team_id: team_id, p_months: months, p_packs: packs, p_consent: consent }, { apikey: publicKey, authorization: login })
    const answer = await asked.json()
    // The database's own answer ("not_admin", "paid_far_ahead"…): the app has the words for each.
    if (!asked.ok) return reply(asked.status, { error: answer.message, code: answer.code })
    const payment = answer as Payment
    if (payment.url) return reply(200, { url: payment.url })

    const page = await openPage(payment, stripeKey)
    const saved = await database('save_plan_session', { p_payment_id: payment.id, p_session_id: page.id, p_url: page.url }, { apikey: secretKey })
    // Not worth stopping for: without it, asking again just goes through Stripe, which answers with the same page.
    if (!saved.ok) console.error('save_plan_session', saved.status, await saved.text())
    return reply(200, { url: page.url })
  } catch (error) {
    console.error(error)
    return reply(502, { error: 'payments_unavailable' })
  }
})
