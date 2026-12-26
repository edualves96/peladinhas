import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { QueryClient, type Query } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { del, get, set } from 'idb-keyval'
import { RefusedError } from '@/data/teams'

const WEEK = 1000 * 60 * 60 * 24 * 7

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep data long enough to survive a week offline; the persister saves it to IndexedDB.
      gcTime: WEEK,
      // Opening the app or a screen asks again, so a game booked a moment ago is there. The saved
      // copy shows meanwhile. These few seconds only spare the same question from parts of one screen.
      staleTime: 5_000,
      networkMode: 'offlineFirst',
      retry: 1,
    },
    mutations: { networkMode: 'offlineFirst' },
  },
})

/**
 * What stays on the device. Also what couldn't be refreshed: without a signal every refresh fails, and
 * dropping the copy then would leave the app empty the next time it opens. Only a refusal drops it, such as
 * a team someone has left.
 */
export const isKept = ({ state, meta }: Query) => state.data !== undefined && !(state.error instanceof RefusedError) && meta?.saved !== false

/**
 * The last good answer, without the failed refresh that may have come after it. Marked as out of date, so
 * opening the app always asks again: it may have been saved a moment before the last change.
 */
export const toSaved = (saved: PersistedClient) =>
  JSON.stringify({
    ...saved,
    clientState: {
      ...saved.clientState,
      queries: saved.clientState.queries.map((query) => ({ ...query, state: { ...query.state, status: 'success', error: null, isInvalidated: true, fetchFailureCount: 0, fetchFailureReason: null } })),
    },
  })

export const persister = createAsyncStoragePersister({
  key: '5aside-cache',
  serialize: toSaved,
  storage: {
    getItem: async (k) => (await get<string>(k)) ?? null,
    setItem: (k, v) => set(k, v),
    removeItem: (k) => del(k),
  },
})

export const persistMaxAge = WEEK

/** Forget everything cached on this device (used on sign-out). */
export async function clearCache() {
  queryClient.clear()
  await persister.removeClient()
}
