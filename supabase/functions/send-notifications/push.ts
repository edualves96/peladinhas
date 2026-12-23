import { encryptNotification, vapidHeaders } from 'npm:@block65/webcrypto-web-push@2.0.0'

export interface Device {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export interface VapidKeys {
  publicKey: string
  privateKey: string
}

/** Local tests only: everything goes to this address instead of to Apple, Google or Mozilla. */
const testUrl = Deno.env.get('PUSH_TEST_URL')

const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

export async function createVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  return { publicKey: base64url(await crypto.subtle.exportKey('raw', pair.publicKey)), privateKey: jwk.d! }
}

// Apple asks for the same signature to be reused for a while. It's good for 12 hours; we keep it for 2.
const signatures = new Map<string, { headers: Record<string, string>; until: number }>()

async function signature(device: Device, vapid: VapidKeys) {
  const service = new URL(device.endpoint).origin
  const kept = signatures.get(service)
  if (kept && kept.until > Date.now()) return kept.headers
  const { headers } = await vapidHeaders(subscription(device), { subject: 'https://5aside.site', ...vapid })
  signatures.set(service, { headers, until: Date.now() + 2 * 60 * 60 * 1000 })
  return headers
}

const subscription = (device: Device) => ({ endpoint: device.endpoint, expirationTime: null, keys: { p256dh: device.p256dh, auth: device.auth } })

/** 'gone': the app was removed or notifications turned off there. 'refused': trying again won't help. */
export type PushResult = { result: 'sent' | 'gone' } | { result: 'retry' | 'refused'; error: string }

export async function sendPush(device: Device, message: unknown, options: { ttl: number; urgent: boolean }, vapid: VapidKeys): Promise<PushResult> {
  const { host, pathname } = new URL(device.endpoint)
  let request: RequestInit
  try {
    request = {
      method: 'POST',
      headers: {
        ...(await signature(device, vapid)),
        ttl: String(options.ttl),
        urgency: options.urgent ? 'high' : 'normal',
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
      },
      body: await encryptNotification(subscription(device), new TextEncoder().encode(JSON.stringify(message))),
    }
  } catch (error) {
    return { result: 'refused', error: `${host}: ${error}` } // the device's keys make no sense
  }
  try {
    const response = await fetch(testUrl ? testUrl + pathname : device.endpoint, { ...request, signal: AbortSignal.timeout(10_000) })
    const text = await response.text()
    if (response.ok) return { result: 'sent' }
    if (response.status === 404 || response.status === 410) return { result: 'gone' }
    const error = `${host}: ${response.status} ${text.slice(0, 200)}`
    return { result: response.status === 429 || response.status >= 500 ? 'retry' : 'refused', error }
  } catch (error) {
    return { result: 'retry', error: `${host}: ${error}` }
  }
}
