import { useSyncExternalStore } from 'react'
import { isAppleTouch, isStandalone } from './device'
import { supabase } from './supabase'

// Notifications on this device. The browser hands out an address for it, which goes to the database;
// from then on, alerts reach the service worker (sw.ts) even with the app closed.

export type PushState =
  | 'checking'
  /** iPhone and iPad only have notifications once the app is on the home screen. */
  | 'install-first'
  | 'unsupported'
  /** Said no to the browser's question. Only the person can undo that, in the browser's settings. */
  | 'blocked'
  | 'off'
  | 'on'

/** On this device, whoever is logged in wants notifications. Survives the browser dropping the address. */
const WANTED = '5aside-push'

let state: PushState = 'checking'
const listeners = new Set<() => void>()

function setState(next: PushState) {
  if (next === state) return
  state = next
  for (const listener of listeners) listener()
}

export const usePushState = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const currentSubscription = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null

/** Looks at what this device allows right now. */
export async function checkPush() {
  if (!supported()) return setState(isAppleTouch() && !isStandalone() ? 'install-first' : 'unsupported')
  if (Notification.permission === 'denied') return setState('blocked')
  const subscription = Notification.permission === 'granted' ? await currentSubscription().catch(() => null) : null
  setState(subscription && localStorage.getItem(WANTED) ? 'on' : 'off')
}

export async function getPushKey(): Promise<string> {
  const { data, error } = await supabase.rpc('push_public_key')
  if (error) throw new Error(error.message)
  if (!data) throw new Error('This server has no push key yet')
  return data
}

const toBytes = (key: string) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const toKey = (bytes: ArrayBuffer | null) =>
  bytes && btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

/** The app installs its service worker moments after opening. In development there isn't one at all. */
const worker = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No service worker')), 10_000)),
  ])

async function subscribe(key: string, welcome: boolean) {
  const { pushManager } = await worker()
  let subscription = await pushManager.getSubscription()
  // An address made for another key would never get our messages.
  if (subscription && toKey(subscription.options.applicationServerKey) !== key) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) })
  if (await save(subscription, welcome)) return
  // Messages to this address no longer arrive, even if the browser doesn't know it yet.
  await subscription.unsubscribe()
  await save(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) }), welcome)
}

/** False when the push service has already told us this address is dead. */
async function save(subscription: PushSubscription, welcome: boolean): Promise<boolean> {
  const { endpoint, keys } = subscription.toJSON()
  const { data, error } = await supabase.rpc('save_push_device', { p_endpoint: endpoint!, p_p256dh: keys!.p256dh!, p_auth: keys!.auth!, p_welcome: welcome })
  if (error) throw new Error(error.message)
  return data
}

/**
 * "Ligar notificações". Must be called straight from the tap, and asks for permission before anything
 * else: iPhones ignore the question if something else is waited for first.
 */
export async function turnOnPush(key: string | undefined) {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return checkPush()
  await subscribe(key ?? (await getPushKey()), true)
  localStorage.setItem(WANTED, 'on')
  setState('on')
}

/** Also when logging out, so the next person on this phone doesn't get someone else's alerts. */
export async function turnOffPush() {
  localStorage.removeItem(WANTED)
  if (!supported()) return
  const subscription = await currentSubscription()
  if (subscription) {
    // Either one is enough: an address the browser gave up is forgotten the next time we write to it.
    await Promise.allSettled([subscription.unsubscribe(), supabase.rpc('forget_push_device', { p_endpoint: subscription.endpoint })])
  }
  await checkPush()
}

/** On every open: tells the database this device is still here, and gets a new address if the browser dropped it. */
export async function keepPushOn() {
  if (!supported() || Notification.permission !== 'granted' || !localStorage.getItem(WANTED)) return checkPush()
  try {
    await subscribe(await getPushKey(), false)
  } finally {
    await checkPush()
  }
}
