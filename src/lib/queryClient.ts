import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { QueryClient } from '@tanstack/react-query'
import { del, get, set } from 'idb-keyval'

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

export const persister = createAsyncStoragePersister({
  key: '5aside-cache',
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
