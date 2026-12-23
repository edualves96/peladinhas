import { describe, expect, it } from 'vitest'
import { answering, tally } from '@/data/games'
import { isClosed, pollTally } from '@/data/polls'
import { createDemoApi } from './api'
import { balanceSides } from './balance'
import { createDemoClient } from './client'
import { addNewPlayer } from './seed'
import { createDemoStore, rollForward } from './store'
import { memoryStorage } from './testing'

// A fixed "today": Saturday 19 December 2026, 12:00 local time.
const SAT = new Date(2026, 11, 19, 12, 0)
const setup = (clock = () => SAT) => {
  const store = createDemoStore(memoryStorage(), clock)
  return { store, api: createDemoApi(store), client: createDemoClient(store, 0) }
}

describe('sample data', () => {
  it('puts the next game on the coming Thursday at 21:00, with 6 of 10 confirmed', async () => {
    const { api } = setup()
    const home = await api.getHome()
    if (!home.team) throw new Error('expected a team')
    const next = new Date(home.nextGame!.startsAt)
    expect(next.getDay()).toBe(4)
    expect(next.getHours()).toBe(21)
    expect(next.getDate()).toBe(24)
    expect(home.nextGame).toMatchObject({ going: 6, maybe: 2, notGoing: 2, noAnswer: 2, missing: 4, myStatus: null, costPerPlayerCents: 500 })
  })

  it('moves every date a week on per full week, so the next game is never in the past', () => {
    const { store } = setup()
    const state = store.read()
    const before = state.db.events.find((e) => e.id === 'e-next')!.starts_at
    const twoWeeksLater = new Date(SAT.getTime() + 15 * 86_400_000)
    expect(rollForward(state, twoWeeksLater)).toBe(true)
    const after = state.db.events.find((e) => e.id === 'e-next')!.starts_at
    expect(new Date(after).getTime() - new Date(before).getTime()).toBe(14 * 86_400_000)
    expect(new Date(after).getDay()).toBe(4)
  })
})

describe('polls', () => {
  const pollOf = async (api: ReturnType<typeof setup>['api'], pollId: string) => (await api.getPoll(pollId)).poll

  it('list the team\'s open polls, and keep closed ones for a week', async () => {
    let now = SAT
    const { api } = setup(() => now)
    expect((await api.getPolls()).polls.map((p) => p.id)).toEqual(['p-dinner', 'p-time'])
    now = new Date(SAT.getTime() + 6 * 86_400_000)
    const { polls } = await api.getPolls()
    expect(polls.every((p) => isClosed(p, now.getTime()))).toBe(true)
    expect(polls).toHaveLength(2)
  })

  it('count one vote per person, which can change or be taken back', async () => {
    const { api } = setup()
    const before = pollTally(await pollOf(api, 'p-dinner'))
    expect(before).toMatchObject({ voted: 8, total: 12, mine: null })
    await api.votePoll('p-dinner', 'po-fri')
    await api.votePoll('p-dinner', 'po-sat')
    expect(pollTally(await pollOf(api, 'p-dinner'))).toMatchObject({ voted: 9, mine: 'po-sat' })
    await api.votePoll('p-dinner', null)
    expect(pollTally(await pollOf(api, 'p-dinner'))).toEqual(before)
  })

  it('refuse a vote after closing, as the real app does', async () => {
    let now = SAT
    const { api } = setup(() => now)
    await api.votePoll('p-dinner', 'po-sat')
    now = new Date(SAT.getTime() + 6 * 86_400_000)
    await expect(api.votePoll('p-dinner', 'po-fri')).rejects.toMatchObject({ code: 'poll_closed' })
  })

  it('can be created and reminded by the captain', async () => {
    const { api } = setup()
    const id = await api.createPoll({ question: 'Que cor?', options: ['Azul', 'Verde'], closesInDays: 2 })
    expect(pollTally(await pollOf(api, id))).toMatchObject({ voted: 0, total: 12 })
    expect(await api.remindPoll(id)).toMatchObject({ people: 11, withoutPush: 0 })
    expect((await pollOf(api, id)).remindedAt).toBe(SAT.toISOString())
  })
})

describe('attendance', () => {
  it('counts my vote, and clearing it takes it back', async () => {
    const { api } = setup()
    await api.setRsvp('e-next', 'going')
    let home = await api.getHome()
    expect(home.team && home.nextGame).toMatchObject({ going: 7, missing: 3, myStatus: 'going', noAnswer: 1 })
    await api.setRsvp('e-next', null)
    home = await api.getHome()
    expect(home.team && home.nextGame).toMatchObject({ going: 6, myStatus: null })
  })

  it('turns invited players into guests of the game once they "accept"', async () => {
    let now = SAT
    const { api } = setup(() => now)
    await api.invitePlayers('e-next', ['o-cn', 'o-rm'])
    now = new Date(SAT.getTime() + 10_000)
    const detail = await api.getEvent('e-next')
    expect(detail.going.filter((p) => p.isGuest).map((p) => p.name)).toEqual(['Carlos N.', 'Rafael M.'])
    expect(detail.card.going).toBe(8)
  })
})

describe('games', () => {
  const input = { date: '2026-12-30', time: '20:30', durationMinutes: 90, venue: 'Pavilhão Novo', address: 'Rua B, Lisboa', minPlayers: 12, costCents: 6000, deadlineHours: 24 }
  const days = (games: { startsAt: string }[]) => games.map((g) => new Date(g.startsAt).getDate())

  it('the captain books a weekly game, and it comes with the next 4 weeks', async () => {
    const { api } = setup()
    const before = (await api.getGames()).games.length
    const id = await api.createGame('game', input, true)
    const { games, venues } = await api.getGames()
    expect(games).toHaveLength(before + 4)
    expect(venues.map((v) => v.name)).toContain('Pavilhão Novo')
    expect((await api.getGame(id)).game).toMatchObject({ repeats: true, cancelled: false, minPlayers: 12, venue: { name: 'Pavilhão Novo', address: 'Rua B, Lisboa' } })
  })

  it('changes one game, or that one and the next ones', async () => {
    const { api } = setup()
    await api.updateGame('e-next', { ...input, date: '2026-12-23' }, 'one')
    const weekly = async () => (await api.getGames()).games.filter((g) => g.kind === 'game')
    expect(days(await weekly())).toEqual([23, 31])
    await api.updateGame('e-next', { ...input, date: '2026-12-22' }, 'next')
    expect(days(await weekly())).toEqual([22, 30])
    expect((await api.getGame('e-next')).game.players.filter((p) => p.status === 'going')).toHaveLength(6)
  })

  it('cancels and puts back, and stops repeating', async () => {
    const { api } = setup()
    await api.setCancelled('e-next', true)
    await expect(api.setRsvp('e-next', 'going')).rejects.toThrow('game_cancelled')
    await api.setCancelled('e-next', false)
    await api.stopRepeating('e-next')
    const games = (await api.getGames()).games.filter((g) => g.kind === 'game')
    expect(games.map((g) => [g.id, g.repeats])).toEqual([['e-next', false]])
  })

  it('counts a guest and says who brought them, and marks an answer after the deadline', async () => {
    let now = SAT
    const { api } = setup(() => now)
    const id = await api.addGuest('e-next', ' Zé ')
    let { game } = await api.getGame('e-next')
    expect(game.guests).toMatchObject([{ name: 'Zé', addedBy: { isMe: true }, canRemove: true }])
    expect(tally(game)).toMatchObject({ going: 7, missing: 3, noAnswer: 2 })
    await api.removeGuest(id)
    now = new Date(2026, 11, 24, 10, 0)
    expect(await api.setRsvp('e-next', 'going')).toEqual({ status: 'going', late: true })
    game = (await api.getGame('e-next')).game
    expect(answering(game, now.getTime())).toBe('late')
    now = new Date(2026, 11, 24, 21, 30)
    await expect(api.setRsvp('e-next', 'maybe')).rejects.toThrow('game_started')
  })

  it('is only changed by the captain and the admin', async () => {
    const { api, client } = setup()
    await client.auth.signOut()
    const id = (await client.auth.signInAsNewPlayer())!.user.id
    await client.from('profiles').upsert({ id, display_name: 'Novo', position: 'mid' }).select('*').single()
    await expect(api.createGame('game', input, false)).rejects.toThrow('not_staff')
    await expect(api.updateGame('e-next', input, 'one')).rejects.toThrow('not_staff')
    await expect(api.setCancelled('e-next', true)).rejects.toThrow('not_staff')
    await expect(api.stopRepeating('e-next')).rejects.toThrow('not_staff')
    await expect(api.addGuest('e-next', 'Zé')).resolves.toBeTruthy()
  })
})

describe("captain's score", () => {
  it('is visible to the captain and admin, and never sent to a plain member', async () => {
    const { api, store, client } = setup()
    const staffView = await api.getTeam()
    expect(staffView.canSeeScores).toBe(true)
    expect(staffView.members.every((m) => typeof m.score === 'number')).toBe(true)

    await client.auth.signOut()
    const newId = (await client.auth.signInAsNewPlayer())!.user.id
    await client.from('profiles').upsert({ id: newId, display_name: 'Novo', position: 'mid' }).select('*').single()
    const memberView = await api.getTeam()
    expect(memberView.canSeeScores).toBe(false)
    expect(memberView.members.every((m) => m.score === undefined)).toBe(true)
    await expect(api.setRating('u-tr', 9)).rejects.toThrow()
    await expect(api.getBalance('e-next', 0)).rejects.toThrow()
    expect(store.read().db.ratings.find((r) => r.user_id === 'u-tr')!.score).toBe(8)
  })

  it('only the captain changes it: the admin stops once the captaincy is handed over', async () => {
    const { api } = setup()
    await api.setRating('u-tr', 9)
    expect((await api.getTeam()).members.find((m) => m.id === 'u-tr')!.score).toBe(9)
    await api.makeCaptain('u-tr')
    const view = await api.getTeam()
    expect(view.canSeeScores).toBe(true)
    expect(view.canEditScores).toBe(false)
    await expect(api.setRating('u-tr', 3)).rejects.toThrow()
  })
})

describe('money', () => {
  it("splits the plan by the actual member count and the pitch by who's going", async () => {
    const { api, store } = setup()
    let money = await api.getMoney()
    expect(money.plan).toMatchObject({ memberCount: 12, perMemberCents: 83 })
    store.write((s) => void addNewPlayer(s.db, 'new-1', SAT))
    store.write((s) => void (s.db.profiles['new-1'] = { id: 'new-1', display_name: 'Novo', position: null, locale: 'pt-PT', email_alerts: true, created_at: '', updated_at: '' }))
    money = await api.getMoney()
    expect(money.plan).toMatchObject({ memberCount: 13, perMemberCents: 77 })

    await api.setRsvp('e-next', 'going')
    money = await api.getMoney()
    if (money.kind !== 'admin') throw new Error('expected the admin view')
    expect(money.canRegister).toMatchObject({ eventId: 'e-next', going: 7 })
    await api.registerPitch('e-next')
    money = await api.getMoney()
    if (money.kind !== 'admin') throw new Error('expected the admin view')
    const latest = money.expenses[0]!
    expect(latest.payers).toHaveLength(6)
    expect(latest.perPlayerCents).toBe(714)
  })

  it('a member claims, only the admin confirms', async () => {
    const { api, client, store } = setup()
    const actAs = (userId: string) => store.write((s) => void (s.signedInAs = userId))
    await client.auth.signOut()
    const id = (await client.auth.signInAsNewPlayer())!.user.id
    await client.from('profiles').upsert({ id, display_name: 'Novo', position: 'mid' }).select('*').single()
    await api.setRsvp('e-next', 'going')
    await client.auth.signInAsSample()
    await api.registerPitch('e-next')

    actAs(id)
    let mine = await api.getMoney()
    if (mine.kind !== 'member') throw new Error('expected the member view')
    const debt = mine.debts[0]!
    expect(debt.status).toBe('owed')
    expect(mine.owedCents).toBe(debt.amountCents)
    await expect(api.setShare(debt.shareId, 'confirmed')).rejects.toThrow()
    await api.setShare(debt.shareId, 'claimed_paid')

    await client.auth.signInAsSample()
    const admin = await api.getMoney()
    if (admin.kind !== 'admin') throw new Error('expected the admin view')
    expect(admin.expenses[0]!.payers.find((p) => p.shareId === debt.shareId)!.status).toBe('claimed_paid')
    await api.setShare(debt.shareId, 'confirmed')

    actAs(id)
    mine = await api.getMoney()
    if (mine.kind !== 'member') throw new Error('expected the member view')
    expect(mine.owedCents).toBe(0)
  })
})

describe('balance sides', () => {
  const players = [9, 8, 8, 7, 7, 6, 6, 5, 5, 4].map((score, i) => ({ key: `p${i}`, score, isGoalkeeper: i === 3 || i === 8 }))

  it('makes two even sides, one goalkeeper each, within a point of each other', () => {
    const r = balanceSides(players, 0)
    expect(r.bibs).toHaveLength(5)
    expect(r.noBibs).toHaveLength(5)
    expect(Math.abs(r.totalBibs - r.totalNoBibs)).toBeLessThanOrEqual(1)
    expect(r.bibs.filter((k) => k === 'p3' || k === 'p8')).toHaveLength(1)
  })

  it('with an odd number, balances the average level, not the total', () => {
    const eleven = [...players, { key: 'p10', score: 6.4, isGoalkeeper: false }]
    const r = balanceSides(eleven, 0)
    expect([r.bibs.length, r.noBibs.length].sort()).toEqual([5, 6])
    const avg = (total: number, n: number) => total / n
    expect(Math.abs(avg(r.totalBibs, r.bibs.length) - avg(r.totalNoBibs, r.noBibs.length))).toBeLessThan(0.5)
  })

  it('"Baralhar" gives other, still balanced, sides', () => {
    const splits = new Set(Array.from({ length: 6 }, (_, seed) => balanceSides(players, seed).bibs.slice().sort().join()))
    expect(splits.size).toBeGreaterThan(1)
    for (let seed = 0; seed < 6; seed++) {
      const r = balanceSides(players, seed)
      expect(Math.abs(r.totalBibs - r.totalNoBibs)).toBeLessThanOrEqual(1)
    }
  })
})
