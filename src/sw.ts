/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

// A new version takes over straight away (registerType: 'autoUpdate').
void self.skipWaiting()
clientsClaim()

// The whole app shell (HTML, JS, CSS, fonts, icons) is cached at install, so the app opens offline.
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Single-page app: every navigation is answered with the cached index.html.
// It sits next to the service worker, which is under /peladinhas/ in the demo build.
registerRoute(new NavigationRoute(createHandlerBoundToURL(new URL('index.html', self.registration.scope).pathname)))

// M3 adds the 'push' and 'notificationclick' handlers here.
