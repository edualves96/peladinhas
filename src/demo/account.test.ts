import { describe, expect, it } from 'vitest'
import { normaliseCode, type NewTeam } from '@/data/teams'
import { createDemoApi } from './api'
import { createDemoClient } from './client'
import { createDemoStore, DEMO_STORAGE_KEY } from './store'
import { memoryStorage } from './testing'

// The whole "Criar conta" path. Fixed "today": Saturday 19 December 2026, 12:00 local time.
const SAT = new Date(2026, 11, 19, 12, 0)
const GAME = { weekday: 1, time: '20:30', venue: 'Pavilhão', costCents: 4000 }
const TEAM: NewTeam = { name: 'Amigos da Bola', city: 'Porto', game: GAME }

function setup() {
  const storage = memoryStorage()
  const store = createDemoStore(storage, () => SAT)
  const client = createDemoClient(store, 0)
  const api = createDemoApi(store)
  /** Email, the code shown on screen, then a name on first login. */
  async function signUp(email: string, display_name = 'Ana') {
    await client.auth.signOut()
    await client.auth.signInWithOtp({ email })
    const { data } = await client.auth.verifyOtp({ email, token: client.auth.shownCode()!, type: 'email' })
    const id = data.session!.user.id
    if (!store.read().db.profiles[id]) await client.from('profiles').upsert({ id, display_name, position: 'mid' }).select('*').single()
    return id
  }
  return { storage, store, client, api, signUp }
}

describe('account by email and code', () => {
  it('only lets the code shown in, for the email it was made for, and only once', async () => {
    const { client } = setup()
    await client.auth.signOut()
    expect(client.auth.shownCode()).toBeNull()
    await client.auth.signInWithOtp({ email: 'ana@exemplo.pt' })
    const code = client.auth.shownCode()!
    expect(code).toMatch(/^\d{6}$/)
    const wrong = code === '111111' ? '222222' : '111111'
    expect((await client.auth.verifyOtp({ email: 'ana@exemplo.pt', token: wrong, type: 'email' })).error?.code).toBe('otp_expired')
    expect((await client.auth.verifyOtp({ email: 'rui@exemplo.pt', token: code, type: 'email' })).error?.code).toBe('otp_expired')
    expect((await client.auth.getSession()).data.session).toBeNull()

    expect((await client.auth.verifyOtp({ email: 'ana@exemplo.pt', token: code, type: 'email' })).error).toBeNull()
    expect((await client.auth.verifyOtp({ email: 'ana@exemplo.pt', token: code, type: 'email' })).error).not.toBeNull()
  })

  it('opens the same account again for the same email, and a new one for another', async () => {
    const { signUp } = setup()
    const ana = await signUp('ana@exemplo.pt')
    expect(await signUp('rui@exemplo.pt')).not.toBe(ana)
    expect(await signUp('ana@exemplo.pt')).toBe(ana)
  })

  it('works on demo data saved before accounts existed', async () => {
    const { storage, store } = setup()
    const saved = structuredClone(store.read())
    delete saved.accounts
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(saved))
    const client = createDemoClient(createDemoStore(storage, () => SAT), 0)
    await client.auth.signInWithOtp({ email: 'ana@exemplo.pt' })
    expect((await client.auth.verifyOtp({ email: 'ana@exemplo.pt', token: client.auth.shownCode()!, type: 'email' })).error).toBeNull()
  })

  it('starts with no team, but with the "Aberto para jogo" settings', async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    expect((await api.getHome()).team).toBeNull()
    expect((await api.getProfileExtras()).prefs).not.toBeNull()
    await expect(api.getTeam()).rejects.toThrow()
  })
})

describe('creating a team', () => {
  it('makes you admin and captain, with the weekly game and a 15-day trial', async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    await api.createTeam(TEAM)
    const home = await api.getHome()
    if (!home.team) throw new Error('expected a team')
    expect(home.team.name).toBe('Amigos da Bola')
    expect(home.role).toEqual({ isAdmin: true, isCaptain: true, isStaff: true })
    const start = new Date(home.nextGame!.startsAt)
    expect([start.getDay(), start.getDate(), start.getHours(), start.getMinutes()]).toEqual([2, 22, 20, 30])
    expect(home.nextGame).toMatchObject({ repeats: 'todas as terças', going: 0, missing: 10, costCents: 4000, venueName: 'Pavilhão' })
    expect(home.upcoming).toHaveLength(3)
    expect((await api.getMoney()).plan).toMatchObject({ trialDaysLeft: 15, memberCount: 1 })
  })

  it('refuses a team with missing or wrong details, and a second team', async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    for (const bad of [{ name: ' ' }, { city: '' }, { game: { ...GAME, venue: '' } }, { game: { ...GAME, time: '25:00' } }, { game: { ...GAME, costCents: -1 } }]) {
      await expect(api.createTeam({ ...TEAM, ...bad })).rejects.toThrow()
    }
    await api.createTeam(TEAM)
    await expect(api.createTeam(TEAM)).rejects.toThrow()
  })

  it('leaves the sample team alone, and fills up with pretend players only once', async () => {
    const { api, signUp, client, store } = setup()
    const before = JSON.stringify(store.read().db.events.filter((e) => e.team_id === 'team-quintas'))
    await signUp('ana@exemplo.pt')
    await api.createTeam(TEAM)
    expect((await api.getTeam()).canSimulateJoins).toBe(true)
    await api.simulateJoins()
    const team = await api.getTeam()
    expect(team.members).toHaveLength(10)
    expect(team.canSimulateJoins).toBe(false)
    await api.simulateJoins()
    expect((await api.getTeam()).members).toHaveLength(10)
    const home = await api.getHome()
    expect(home.team && home.nextGame).toMatchObject({ going: 6, maybe: 1, notGoing: 1, noAnswer: 2 })

    await client.auth.signInAsSample()
    expect((await api.getTeam()).members).toHaveLength(12)
    expect((await api.getTeam()).canSimulateJoins).toBe(false)
    await expect(api.simulateJoins()).rejects.toThrow()
    expect(JSON.stringify(store.read().db.events.filter((e) => e.team_id === 'team-quintas'))).toBe(before)
  })

  it("can't register a pitch when only the person paying is going", async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    await api.createTeam(TEAM)
    const home = await api.getHome()
    if (!home.team) throw new Error('expected a team')
    await api.setRsvp(home.nextGame!.id, 'going')
    const money = await api.getMoney()
    expect(money.kind === 'admin' && money.canRegister?.going).toBe(0)
  })
})

describe('leaving', () => {
  it('lets a member go, but the admin only once nobody else is left', async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    await api.createTeam(TEAM)
    const { inviteCode } = await api.getTeam()
    await signUp('rui@exemplo.pt', 'Rui')
    await api.joinByCode(inviteCode)
    await signUp('ana@exemplo.pt')
    await expect(api.leaveTeam()).rejects.toThrow('admin_must_hand_over')
    await signUp('rui@exemplo.pt')
    await api.leaveTeam()
    expect(await api.getMyTeams()).toEqual([])
    await signUp('ana@exemplo.pt')
    await api.leaveTeam()
    expect(await api.getMyTeams()).toEqual([])
    expect(await api.getInvite(inviteCode)).toEqual({ found: false })
  })

  it("renewing the link stops the old one, except for the sample team's", async () => {
    const { api, signUp, client } = setup()
    await signUp('ana@exemplo.pt')
    await api.createTeam(TEAM)
    const before = (await api.getTeam()).inviteCode
    await api.renewInvite()
    expect((await api.getTeam()).inviteCode).not.toBe(before)
    expect(await api.getInvite(before)).toEqual({ found: false })
    await client.auth.signInAsSample()
    expect((await api.getTeam()).canRenewInvite).toBe(false)
    await expect(api.renewInvite()).rejects.toThrow()
  })
})

describe('invites', () => {
  it('reads a code or a whole link, in any case', () => {
    for (const text of ['quintas', ' QUINTAS ', 'https://x.pt/peladinhas/convite/quintas', 'https://x.pt/convite/QUINTAS/']) {
      expect(normaliseCode(text)).toBe('QUINTAS')
    }
    expect(normaliseCode('  ')).toBe('')
  })

  it('joins as a plain member, who gets no scores', async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    expect(await api.getInvite('quintas')).toMatchObject({ found: true, members: 12, full: false, alreadyIn: false, otherTeam: null })
    await api.joinByCode('quintas')
    const team = await api.getTeam()
    expect(team.role).toEqual({ isAdmin: false, isCaptain: false, isStaff: false })
    expect(team.members.every((m) => m.score === undefined)).toBe(true)
    expect(await api.getInvite('quintas')).toMatchObject({ alreadyIn: true, members: 13 })
    await expect(api.joinByCode('quintas')).rejects.toThrow()
  })

  it("works for a team made in the demo, with that team's own code", async () => {
    const { api, signUp } = setup()
    await signUp('ana@exemplo.pt')
    await api.createTeam(TEAM)
    const { inviteCode } = await api.getTeam()
    expect(inviteCode).toMatch(/^[A-Z0-9]{6}$/)
    await signUp('rui@exemplo.pt', 'Rui')
    await api.joinByCode(inviteCode)
    expect((await api.getTeam()).members.map((m) => m.name).sort()).toEqual(['Ana', 'Rui'])
  })

  it('refuses an unknown code, a full team, and a second team', async () => {
    const { api, signUp } = setup()
    await signUp('zero@exemplo.pt')
    expect(await api.getInvite('NADA')).toEqual({ found: false })
    await expect(api.joinByCode('NADA')).rejects.toThrow()
    for (const n of [1, 2, 3]) {
      await signUp(`p${n}@exemplo.pt`, `P${n}`)
      await api.joinByCode('QUINTAS')
    }
    await signUp('zero@exemplo.pt')
    expect(await api.getInvite('QUINTAS')).toMatchObject({ full: true, members: 15 })
    await expect(api.joinByCode('QUINTAS')).rejects.toThrow()
    await api.createTeam(TEAM)
    expect(await api.getInvite('QUINTAS')).toMatchObject({ otherTeam: 'Amigos da Bola' })
  })
})
