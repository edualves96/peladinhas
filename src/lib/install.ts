import { useSyncExternalStore } from 'react'
import { isStandalone } from './device'

// "Instalar app": Chrome, Edge and Android fire `beforeinstallprompt` when the app can be installed.
// We keep that event and show our own button, which opens the browser's install dialog.
// iPhone/iPad have no such event: there the button shows the Share › Add to Home Screen steps.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallMode = 'installed' | 'prompt' | 'ios' | 'manual'

let promptEvent: BeforeInstallPromptEvent | null = null
let installedNow = false
let version = 0
const listeners = new Set<() => void>()

function changed() {
  version++
  for (const listener of listeners) listener()
}

/** Call once at start-up, before the app renders: the event can fire very early. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's own mini-banner away; our button opens the same dialog.
    event.preventDefault()
    promptEvent = event as BeforeInstallPromptEvent
    changed()
  })
  window.addEventListener('appinstalled', () => {
    installedNow = true
    promptEvent = null
    changed()
  })
}

export function installMode(userAgent = navigator.userAgent): InstallMode {
  if (installedNow || isStandalone()) return 'installed'
  if (promptEvent) return 'prompt'
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  return 'manual'
}

/** Opens the browser's install dialog. Resolves to true if the person installed the app. */
export async function promptInstall(): Promise<boolean> {
  const event = promptEvent
  if (!event) return false
  await event.prompt()
  const { outcome } = await event.userChoice
  // The event can only be used once.
  promptEvent = null
  if (outcome === 'accepted') installedNow = true
  changed()
  return outcome === 'accepted'
}

export function useInstallMode(): InstallMode {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
  )
  return installMode()
}
