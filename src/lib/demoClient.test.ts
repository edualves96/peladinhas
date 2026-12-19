import { describe, expect, it } from 'vitest'
import { createDemoClient, DEMO_STORAGE_KEY, SAMPLE_USER_ID, type DemoStorage } from './demoClient'

function memoryStorage(): DemoStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

describe('demo client', () => {
  it('starts signed in as the sample player, who already has a profile', async () => {
    const client = createDemoClient(memoryStorage(), 0)
    const { data } = await client.auth.getSession()
    expect(data.session?.user.id).toBe(SAMPLE_USER_ID)

    const profile = await client.from('profiles').select('*').eq('id', SAMPLE_USER_ID).maybeSingle()
    expect(profile.data?.display_name).toBe('Jogador Demo')
  })

  it('signs out, then back in as the sample player without an email', async () => {
    const client = createDemoClient(memoryStorage(), 0)
    const events: string[] = []
    client.auth.onAuthStateChange((event) => events.push(event))

    await client.auth.signOut({ scope: 'local' })
    expect((await client.auth.getSession()).data.session).toBeNull()

    const session = await client.auth.signInAsSample()
    expect(session?.user.id).toBe(SAMPLE_USER_ID)
    expect(events).toEqual(['SIGNED_OUT', 'SIGNED_IN'])
  })

  it('lets a new player in with no profile, then saves one that survives a reload', async () => {
    const storage = memoryStorage()
    const client = createDemoClient(storage, 0)
    await client.auth.signOut()

    const session = await client.auth.signInAsNewPlayer()
    const id = session!.user.id
    expect(id).not.toBe(SAMPLE_USER_ID)
    // No profile yet, so the app shows the first-login screen.
    expect((await client.from('profiles').select('*').eq('id', id).maybeSingle()).data).toBeNull()

    const saved = await client.from('profiles').upsert({ id, display_name: 'Rui', position: 'gk' }).select('*').single()
    expect(saved.data).toMatchObject({ id, display_name: 'Rui', position: 'gk', locale: 'pt-PT' })

    const reloaded = createDemoClient(storage, 0)
    expect((await reloaded.auth.getSession()).data.session?.user.id).toBe(id)
    expect((await reloaded.from('profiles').select('*').eq('id', id).maybeSingle()).data?.display_name).toBe('Rui')
    expect(storage.data.has(DEMO_STORAGE_KEY)).toBe(true)
  })
})
