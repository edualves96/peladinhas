import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { isFromStripe } from '../../supabase/functions/stripe-webhook/signature'

const SECRET = 'whsec_for_this_test'
const NOW = Date.UTC(2027, 1, 1, 12)
const at = NOW / 1000
const body = '{"type":"checkout.session.completed"}'
const sign = (t: number, text = body, secret = SECRET) => createHmac('sha256', secret).update(`${t}.${text}`).digest('hex')
const check = (header: string | null, text = body, secret = SECRET) => isFromStripe(text, header, secret, NOW)

describe('messages from Stripe', () => {
  it('accepts a signed one, whatever else is in the header', async () => {
    expect(await check(`t=${at},v1=${sign(at)}`)).toBe(true)
    // While a secret is being replaced there are two signatures, and test messages have a v0.
    expect(await check(`t=${at},v1=${sign(at, body, 'old')},v1=${sign(at)},v0=${sign(at)},secret=whsec_***,destination=we_1`)).toBe(true)
  })

  it('refuses one that was changed, signed by someone else, or not signed', async () => {
    expect(await check(`t=${at},v1=${sign(at)}`, body.replace('completed', 'expired'))).toBe(false)
    expect(await check(`t=${at},v1=${sign(at, body, 'guess')}`)).toBe(false)
    expect(await check(`t=${at},v0=${sign(at)}`)).toBe(false)
    expect(await check(`v1=${sign(at)}`)).toBe(false)
    expect(await check(`t=${at},v1=`)).toBe(false)
    expect(await check('')).toBe(false)
    expect(await check(null)).toBe(false)
  })

  it('refuses an old one sent again', async () => {
    const old = at - 6 * 60
    expect(await check(`t=${old},v1=${sign(old)}`)).toBe(false)
    expect(await check(`t=${at},v1=${sign(old)}`)).toBe(false)
  })

  it('refuses everything without a secret', async () => {
    expect(await check(`t=${at},v1=${sign(at, body, 'x')}`, body, '')).toBe(false)
  })
})
