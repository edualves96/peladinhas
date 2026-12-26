// A pretend Stripe for this computer (npm run pretend-stripe): the payment page, and the signed messages Stripe
// sends when something is paid or given back. No money, no account and no real keys. It refuses what the real one
// would, as far as its docs say, but it isn't the real one: before launch, try it with Stripe's own test keys too.
//
// http://localhost:8898 lists what was paid, with a button to give it back.

import { createHmac, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const PORT = 8898
const WEBHOOK = 'http://127.0.0.1:55321/functions/v1/stripe-webhook'
const SECRET = 'pretend'

const sessions = new Map()
const byIdempotencyKey = new Map()
/** For tests: what Stripe's messages do. "normal", "late" (10 seconds), "twice" or "never" (send them later with /send). */
let messages = 'normal'

const id = (prefix) => `${prefix}_pretend_${randomBytes(9).toString('hex')}`
const now = () => Math.floor(Date.now() / 1000)

/** Only the fields we use, as they are in docs.stripe.com/api/checkout/sessions/create. A typo is refused, as there. */
const KNOWN = [
  /^mode$/, /^payment_method_types\[\d\]$/, /^line_items\[0\]\[quantity\]$/, /^line_items\[0\]\[price_data\]\[(currency|unit_amount)\]$/,
  /^line_items\[0\]\[price_data\]\[product_data\]\[(name|description)\]$/, /^client_reference_id$/, /^payment_intent_data\[description\]$/,
  /^custom_fields\[0\]\[(key|type|optional)\]$/, /^custom_fields\[0\]\[label\]\[(type|custom)\]$/, /^custom_fields\[0\]\[numeric\]\[(minimum|maximum)_length\]$/,
  /^locale$/, /^expires_at$/, /^success_url$/, /^cancel_url$/,
]

function whatIsWrong(form) {
  const unknown = [...form.keys()].find((name) => !KNOWN.some((known) => known.test(name)))
  if (unknown) return `Received unknown parameter: ${unknown}`
  const cents = Number(form.get('line_items[0][price_data][unit_amount]'))
  if (form.get('mode') !== 'payment' || !Number.isInteger(cents) || cents < 50) return 'Invalid mode or amount'
  if (form.get('line_items[0][price_data][currency]') !== 'eur') return 'MB WAY only takes euros'
  if (!form.get('line_items[0][price_data][product_data][name]')) return 'You passed an empty string for the product name'
  const left = Number(form.get('expires_at')) - now()
  if (!(left >= 30 * 60 && left <= 24 * 60 * 60)) return 'The `expires_at` timestamp must be between 30 minutes and 24 hours from Checkout Session creation.'
  for (const url of ['success_url', 'cancel_url']) if (!URL.canParse(form.get(url) ?? '')) return `Not a valid URL: ${url}`
  return null
}

async function tell(type, object, at = now()) {
  const body = JSON.stringify({ id: id('evt'), object: 'event', type, created: at, livemode: false, data: { object } })
  const sentAt = now()
  const signature = createHmac('sha256', SECRET).update(`${sentAt}.${body}`).digest('hex')
  const response = await fetch(WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${sentAt},v1=${signature}` }, body })
  const answer = `${type}: ${response.status} ${await response.text()}`
  console.log(answer)
  return answer
}

const paid = (session) => tell('checkout.session.completed', { ...session.object, status: 'complete', payment_status: 'paid' }, session.paidAt)

function pay(session) {
  session.paidAt = now()
  session.object.payment_intent = id('pi')
  if (messages === 'normal') return paid(session)
  if (messages === 'late') setTimeout(() => void paid(session), 10_000)
  if (messages === 'twice') return Promise.all([paid(session), paid(session), paid(session)])
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const page = (content) => `<!doctype html><html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Stripe a fingir</title><style>body{font:16px system-ui;max-width:26rem;margin:2rem auto;padding:0 1rem}button{font:inherit;padding:.8rem;width:100%;margin:.3rem 0}</style>
<p><b>Stripe a fingir</b>: aqui não há dinheiro nenhum.</p>${content}`
const button = (action, text) => `<form method="post" action="${action}"><button>${text}</button></form>`
const euros = (cents) => `€${(cents / 100).toFixed(2).replace('.', ',')}`

createServer(async (request, response) => {
  let body = ''
  for await (const chunk of request) body += chunk
  const { pathname, searchParams } = new URL(request.url, `http://localhost:${PORT}`)
  const json = (status, value) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  const html = (content) => response.writeHead(200, { 'content-type': 'text/html' }).end(page(content))
  const go = (url) => response.writeHead(303, { location: url }).end()
  const [, what, sessionId, action] = pathname.split('/')
  const session = sessions.get(sessionId)

  if (request.method === 'POST' && pathname === '/v1/checkout/sessions') {
    if (request.headers.authorization !== `Bearer ${SECRET}`) return json(401, { error: { message: 'Invalid API Key provided' } })
    const before = byIdempotencyKey.get(request.headers['idempotency-key'])
    if (before) {
      if (before.body !== body) return json(400, { error: { type: 'idempotency_error', message: 'Keys for idempotent requests can only be used with the same parameters they were first used with.' } })
      return json(200, before.object)
    }
    const form = new URLSearchParams(body)
    const wrong = whatIsWrong(form)
    if (wrong) return json(400, { error: { type: 'invalid_request_error', message: wrong } })
    const newId = id('cs')
    const object = {
      id: newId, object: 'checkout.session', status: 'open', payment_status: 'unpaid', payment_intent: null, currency: 'eur',
      amount_total: Number(form.get('line_items[0][price_data][unit_amount]')), client_reference_id: form.get('client_reference_id'),
      url: `http://localhost:${PORT}/pay/${newId}`,
    }
    const made = { object, body, form }
    sessions.set(newId, made)
    byIdempotencyKey.set(request.headers['idempotency-key'], made)
    return json(200, object)
  }
  if (pathname === '/messages') return json(200, { messages: (messages = searchParams.get('are') ?? messages) })
  if (what === 'send' && session) return json(200, { answer: await paid(session) })

  if (what === 'pay' && session && request.method === 'GET') {
    if (session.paidAt) return html('<p>Este pagamento já foi feito.</p>')
    const { form, object } = session
    return html(`<h1>${euros(object.amount_total)}</h1><p>${escape(form.get('line_items[0][price_data][product_data][name]'))}<br>${escape(form.get('line_items[0][price_data][product_data][description]'))}</p>
      ${button(`/pay/${object.id}/yes`, 'Pagar com MB WAY')}${button(`/pay/${object.id}/yes`, 'Pagar com cartão')}<p><a href="${escape(form.get('cancel_url'))}">Voltar sem pagar</a></p>`)
  }
  if (what === 'pay' && session && action === 'yes' && request.method === 'POST') {
    if (!session.paidAt) await pay(session)
    return go(session.form.get('success_url'))
  }
  if (what === 'refund' && session?.paidAt && request.method === 'POST') {
    const cents = Number(searchParams.get('cents') ?? session.object.amount_total)
    await tell('charge.refunded', { id: id('ch'), object: 'charge', payment_intent: session.object.payment_intent, amount: session.object.amount_total, amount_refunded: cents, refunded: cents === session.object.amount_total })
    return go('/')
  }
  if (pathname === '/') {
    const list = [...sessions.values()].filter((s) => s.paidAt).reverse()
    return html(list.map((s) => `<p>${euros(s.object.amount_total)} · ${escape(s.form.get('payment_intent_data[description]'))}</p>${button(`/refund/${s.object.id}`, 'Devolver tudo')}`).join('') || '<p>Ainda não há pagamentos.</p>')
  }
  json(404, { error: { message: `Unrecognized request URL (${request.method}: ${pathname})` } })
}).listen(PORT, () => console.log(`Pretend Stripe on http://localhost:${PORT}`))
