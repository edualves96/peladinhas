import { describe, expect, it } from 'vitest'
import { isFromStripe } from '../../supabase/functions/stripe-webhook/signature'

const SECRET = 'whsec_for_this_test'
const NOW = Date.UTC(2027, 1, 1, 12)
const at = NOW / 1000
const body = '{"type":"checkout.session.completed"}'
async function sign(t: number, text = body, secret = SECRET) {
  const bytes = (x: string) => new TextEncoder().encode(x)
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(`${t}.${text}`)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const check = (header: string | null, text = body, secret = SECRET) => isFromStripe(text, header, secret, NOW)

describe('messages from Stripe', () => {
  it("accepts one signed by another program", async () => {
    // echo -n '1801483200.{"type":"checkout.session.completed"}' | openssl dgst -sha256 -hmac whsec_for_this_test
    expect(at).toBe(1801483200)
    expect(await check(`t=${at},v1=f3415ed8d23bb1e7fac6c918e2b97f1ca866d4a1b7a2c340eca205af825fdf2e`)).toBe(true)
  })

  it('accepts a signed one, whatever else is in the header', async () => {
    expect(await check(`t=${at},v1=${await sign(at)}`)).toBe(true)
    // While a secret is being replaced there are two signatures, and test messages have a v0.
    expect(await check(`t=${at},v1=${await sign(at, body, 'old')},v1=${await sign(at)},v0=${await sign(at)},secret=whsec_***,destination=we_1`)).toBe(true)
  })

  it('refuses one that was changed, signed by someone else, or not signed', async () => {
    expect(await check(`t=${at},v1=${await sign(at)}`, body.replace('completed', 'expired'))).toBe(false)
    expect(await check(`t=${at},v1=${await sign(at, body, 'guess')}`)).toBe(false)
    expect(await check(`t=${at},v0=${await sign(at)}`)).toBe(false)
    expect(await check(`v1=${await sign(at)}`)).toBe(false)
    expect(await check(`t=${at},v1=`)).toBe(false)
    expect(await check('')).toBe(false)
    expect(await check(null)).toBe(false)
  })

  it('refuses an old one sent again', async () => {
    const old = at - 6 * 60
    expect(await check(`t=${old},v1=${await sign(old)}`)).toBe(false)
    expect(await check(`t=${at},v1=${await sign(old)}`)).toBe(false)
  })

  it('refuses everything without a secret', async () => {
    expect(await check(`t=${at},v1=${await sign(at, body, 'x')}`, body, '')).toBe(false)
  })
})
