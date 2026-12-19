import { describe, expect, it } from 'vitest'
import { createDemoClient, DEMO_STORAGE_KEY, SAMPLE_EMAIL, type DemoStorage } from './demoClient'

function memoryStorage(): DemoStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

describe('demo client', () => {
  it('starts signed in as the sample player, who already has a profile', async () => {
    const client = createDemoClient(memoryStorage(), 0)
    const { data } = await client.auth.getSession()
    expect(data.session?.user.email).toBe(SAMPLE_EMAIL)

    const profile = await client.from('profiles').select('*').eq('id', data.session!.user.id).maybeSingle()
    expect(profile.data?.display_name).toBe('Jogador Demo')
  })

  it('signs out, then lets any email in with any 6-digit code', async () => {
    const storage = memoryStorage()
    const client = createDemoClient(storage, 0)
    const events: string[] = []
    client.auth.onAuthStateChange((event) => events.push(event))

    await client.auth.signOut({ scope: 'local' })
    expect((await client.auth.getSession()).data.session).toBeNull()

    const wrong = await client.auth.verifyOtp({ email: 'ana@exemplo.pt', token: '12a', type: 'email' })
    expect(wrong.error?.code).toBe('otp_expired')

    const ok = await client.auth.verifyOtp({ email: 'ana@exemplo.pt', token: '123456', type: 'email' })
    expect(ok.error).toBeNull()
    expect(ok.data.session?.user.email).toBe('ana@exemplo.pt')
    expect(events).toEqual(['SIGNED_OUT', 'SIGNED_IN'])

    // A new player has no profile yet, so the app shows the first-login screen.
    const none = await client.from('profiles').select('*').eq('id', ok.data.session!.user.id).maybeSingle()
    expect(none.data).toBeNull()
  })

  it('saves a profile and keeps it after a reload', async () => {
    const storage = memoryStorage()
    const client = createDemoClient(storage, 0)
    const { session } = (await client.auth.verifyOtp({ email: 'rui@exemplo.pt', token: '000000', type: 'email' })).data
    const id = session!.user.id

    const saved = await client.from('profiles').upsert({ id, display_name: 'Rui', position: 'gk' }).select('*').single()
    expect(saved.data).toMatchObject({ id, display_name: 'Rui', position: 'gk', locale: 'pt-PT' })

    const reloaded = createDemoClient(storage, 0)
    expect((await reloaded.auth.getSession()).data.session?.user.id).toBe(id)
    expect((await reloaded.from('profiles').select('*').eq('id', id).maybeSingle()).data?.display_name).toBe('Rui')
    expect(storage.data.has(DEMO_STORAGE_KEY)).toBe(true)
  })
})
