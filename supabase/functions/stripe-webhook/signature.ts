// Whether a message really comes from Stripe (docs.stripe.com/webhooks, "Verify manually"). No imports: the tests run it too.

const TOLERANCE_SECONDS = 5 * 60

const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((byte) => parseInt(byte, 16)))

/** `body` is exactly what arrived, before any parsing. `header` is "t=…,v1=…", sometimes with more than one v1 and other things to ignore. */
export async function isFromStripe(body: string, header: string | null, secret: string, now = Date.now()): Promise<boolean> {
  const parts = (header ?? '').split(',').map((part) => part.trim().split('='))
  const sentAt = parts.find(([name]) => name === 't')?.[1] ?? ''
  const signatures = parts.flatMap(([name, value]) => (name === 'v1' && /^[0-9a-f]{64}$/.test(value ?? '') ? [value!] : []))
  if (!secret || !/^\d+$/.test(sentAt) || Math.abs(now / 1000 - Number(sentAt)) > TOLERANCE_SECONDS) return false

  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const checks = await Promise.all(signatures.map((signature) => crypto.subtle.verify('HMAC', key, fromHex(signature), encoder.encode(`${sentAt}.${body}`))))
  return checks.includes(true)
}
