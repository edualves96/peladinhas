import { describe, expect, it } from 'vitest'
import { createDemoClient, SAMPLE_USER_ID } from './client'
import { createDemoStore, DEMO_STORAGE_KEY } from './store'
import { memoryStorage } from './testing'

describe('demo client', () => {
  it('starts signed in as the sample player, who already has a profile', async () => {
    const client = createDemoClient(createDemoStore(memoryStorage()), 0)
    expect((await client.auth.getSession()).data.session?.user.id).toBe(SAMPLE_USER_ID)
    const profile = await client.from('profiles').select('*').eq('id', SAMPLE_USER_ID).maybeSingle()
    expect(profile.data?.display_name).toBe('Jogador Demo')
  })

  it('signs out, then back in as the sample player without an email', async () => {
    const client = createDemoClient(createDemoStore(memoryStorage()), 0)
    const events: string[] = []
    client.auth.onAuthStateChange((event: string) => events.push(event))
    await client.auth.signOut({ scope: 'local' })
    expect((await client.auth.getSession()).data.session).toBeNull()
    expect((await client.auth.signInAsSample())?.user.id).toBe(SAMPLE_USER_ID)
    expect(events).toEqual(['SIGNED_OUT', 'SIGNED_IN'])
  })

  it('lets a new player in with no profile, joins them to the team, and keeps their profile after a reload', async () => {
    const storage = memoryStorage()
    const store = createDemoStore(storage)
    const client = createDemoClient(store, 0)
    await client.auth.signOut()
    const id = (await client.auth.signInAsNewPlayer())!.user.id
    expect(id).not.toBe(SAMPLE_USER_ID)
    expect((await client.from('profiles').select('*').eq('id', id).maybeSingle()).data).toBeNull()
    expect(store.read().db.members.some((m) => m.user_id === id)).toBe(true)

    await client.from('profiles').upsert({ id, display_name: 'Rui', position: 'gk' }).select('*').single()
    const reloaded = createDemoClient(createDemoStore(storage), 0)
    expect((await reloaded.auth.getSession()).data.session?.user.id).toBe(id)
    expect((await reloaded.from('profiles').select('*').eq('id', id).maybeSingle()).data?.display_name).toBe('Rui')
    expect(storage.data.has(DEMO_STORAGE_KEY)).toBe(true)
  })
})
