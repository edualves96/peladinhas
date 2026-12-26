import { dehydrate, hydrate, QueryClient } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { describe, expect, it } from 'vitest'
import { RefusedError } from '@/data/teams'
import { isKept, toSaved } from './queryClient'

/** Fetches once, then again with `then`, and opens the app again from what was saved. */
async function reopen(then: () => unknown, meta?: Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await client.fetchQuery({ queryKey: ['games'], queryFn: () => 'saved', meta })
  await client.fetchQuery({ queryKey: ['games'], queryFn: then as () => string, meta }).catch(() => undefined)
  const saved = toSaved({ buster: '', timestamp: 0, clientState: dehydrate(client, { shouldDehydrateQuery: isKept }) })
  const next = new QueryClient()
  hydrate(next, (JSON.parse(saved) as PersistedClient).clientState)
  return next.getQueryState(['games'])
}

describe('what stays on the device', () => {
  it('keeps the last good answer when a refresh fails', async () => {
    const state = await reopen(() => Promise.reject(new Error('Failed to fetch')))
    expect(state).toMatchObject({ data: 'saved', status: 'success', error: null })
  })
  it('keeps the newest answer, and asks again when the app opens', async () => {
    expect(await reopen(() => 'newer')).toMatchObject({ data: 'newer', status: 'success', isInvalidated: true })
  })
  it('forgets what the server now refuses', async () => {
    expect(await reopen(() => Promise.reject(new RefusedError('not_found')))).toBeUndefined()
  })
  it("never keeps what isn't meant to be saved", async () => {
    expect(await reopen(() => 'newer', { saved: false })).toBeUndefined()
  })
})
