// Stripe calls this when a payment for a plan goes through, or when the owner gives one back. This is the only way
// a team gets its months. Anything but a 2xx makes Stripe try again, for up to 3 days, and shows up in its dashboard.

import { isFromStripe } from './signature.ts'

const secretKey: string = Object.values<string>(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'))[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

async function database(name: string, args: Record<string, unknown>): Promise<string> {
  const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: secretKey },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15_000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${name}: ${response.status} ${text}`)
  return JSON.parse(text)
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

Deno.serve(async (request) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
  if (!secret) {
    console.error('STRIPE_WEBHOOK_SECRET is not set')
    return new Response(null, { status: 503 })
  }
  const body = await request.text()
  if (request.method !== 'POST' || !(await isFromStripe(body, request.headers.get('stripe-signature'), secret))) return new Response(null, { status: 400 })

  try {
    const event = JSON.parse(body)
    const at = new Date(event.created * 1000).toISOString()
    const thing = event.data.object
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        // Finishing the page isn't paying: some ways to pay only go through later, and then the second message comes.
        if (thing.payment_status !== 'paid' || !UUID.test(thing.client_reference_id ?? '')) break
        return Response.json({
          done: await database('confirm_plan_payment', {
            p_payment_id: thing.client_reference_id,
            p_session_id: thing.id,
            p_payment_intent: thing.payment_intent,
            p_cents: thing.amount_total,
            p_currency: thing.currency,
            p_paid_at: at,
          }),
        })
      case 'charge.refunded':
        return Response.json({ done: await database('refund_plan_payment', { p_payment_intent: thing.payment_intent, p_cents: thing.amount_refunded, p_refunded_at: at }) })
    }
    return Response.json({ done: 'nothing' })
  } catch (error) {
    console.error(error)
    return Response.json({ error: String(error) }, { status: 500 })
  }
})
