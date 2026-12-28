/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { addPlugins, cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { PUBLIC_PAGES } from './lib/addresses'
import { isRightFile } from './lib/rightFile'

declare let self: ServiceWorkerGlobalScope

// A new version takes over straight away (registerType: 'autoUpdate').
void self.skipWaiting()
clientsClaim()

// The whole app shell (HTML, JS, CSS, fonts, icons) is cached at install, so the app opens offline.
// If one file isn't the right one, nothing changes: the version before keeps working, and the next
// time the app opens it tries again.
const files = self.__WB_MANIFEST
const addresses = new Set(files.map((file) => new URL(typeof file === 'string' ? file : file.url, self.location.href).href))
cleanupOutdatedCaches()
addPlugins([{ cacheWillUpdate: async ({ request, response }) => ((await isRightFile(request.url, response, addresses)) ? response : null) }])
precacheAndRoute(files)

// Single-page app: every navigation is answered with the cached index.html.
// It sits next to the service worker, which is under /peladinhas/ in the demo build.
// The pages that aren't the app come from the server, and so do robots.txt and the like.
const notTheApp = [new RegExp(`^(?:${PUBLIC_PAGES.join('|')})(?:\\.html|/)?(?:\\?|$)`), /^\/[\w-]+\.(?:txt|xml)$/, /^\/imagens\//]
registerRoute(new NavigationRoute(createHandlerBoundToURL(new URL('index.html', self.registration.scope).pathname), { denylist: notTheApp }))

// ---------- alerts (M3): written by supabase/functions/send-notifications ----------

interface AlertMessage {
  title: string
  body: string
  /** The screen it opens, such as "/jogo/<id>". */
  path: string
  /** A newer alert with the same tag takes the place of the older one. */
  tag: string
}

self.addEventListener('push', (event) => event.waitUntil(showAlert(event.data)))

/** Always shows something: a browser stops delivering to apps that receive messages and stay quiet. */
async function showAlert(data: PushMessageData | null) {
  let message: AlertMessage = { title: '5aside', body: 'Há novidades na tua equipa.', path: '/notificacoes', tag: 'app' }
  try {
    message = { ...message, ...(data?.json() as Partial<AlertMessage>) }
  } catch {
    // Not ours, or cut short. The general message will do.
  }
  const { title, body, path, tag } = message
  const image = (name: string) => new URL(name, self.registration.scope).href
  // `renotify` (buzz again when replacing an older one) isn't in TypeScript's list yet.
  const options: NotificationOptions & { renotify: boolean } = {
    body, tag, renotify: true, lang: 'pt-PT', icon: image('pwa-192x192.png'), badge: image('badge-96x96.png'), data: { path },
  }
  await self.registration.showNotification(title, options)
  // An open app shows it in the bell, and refreshes the game, straight away.
  for (const window of await self.clients.matchAll({ type: 'window' })) window.postMessage({ type: 'alert' })
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openApp((event.notification.data as { path?: string } | null)?.path ?? '/'))
})

/** Brings the open app to the front, on the right screen. Opens it if it's closed. */
async function openApp(path: string) {
  const [window] = await self.clients.matchAll({ type: 'window' })
  if (!window) {
    await self.clients.openWindow(new URL(path.replace(/^\/+/, ''), self.registration.scope))
    return
  }
  window.postMessage({ type: 'open', path })
  await window.focus()
}
