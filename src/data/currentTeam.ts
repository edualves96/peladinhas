import { useSyncExternalStore } from 'react'

// Which team this person last looked at, on this device. Only a preference: the database
// decides which teams they can actually open.

const keyFor = (userId: string) => `5aside-team:${userId}`
const listeners = new Set<() => void>()

function read(userId: string): string | null {
  try {
    return window.localStorage.getItem(keyFor(userId))
  } catch {
    return null
  }
}

export function setCurrentTeam(userId: string, teamId: string) {
  try {
    window.localStorage.setItem(keyFor(userId), teamId)
  } catch {
    // Storage is off (private mode): the first team opens instead.
  }
  for (const listener of listeners) listener()
}

export function useCurrentTeamId(userId: string): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => read(userId),
  )
}
