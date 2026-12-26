import { describe, expect, it } from 'vitest'
import { answering, myStatus, tally } from '@/data/games'
import { myDebt, mySummary, paymentTally } from '@/data/money'
import { addDays, newMonths } from '@/data/plan'
import { isClosed, pollTally } from '@/data/polls'
import { peopleGoing, sidesNow } from '@/data/sides'
import { dateValue } from '@/lib/format'
import { createDemoApi } from './api'
import { createDemoClient } from './client'
import { planPeriods } from './plan'
import { SAMPLE_USER_ID } from './seed'
import { createDemoStore, rollForward } from './store'
import { memoryStorage, nextGame } from './testing'

// A fixed "today": Saturday 19 December 2026, 12:00 local time.
const SAT = new Date(2026, 11, 19, 12, 0)
const setup = (clock = () => SAT) => {
  const store = createDemoStore(memoryStorage(), clock)
  return { store, api: createDemoApi(store), client: createDemoClient(store, 0) }
}

describe('sample data', () => {
  it('puts the next game on the coming Thursday at 21:00, with 6 of 10 confirmed', async () => {
    const { api } = setup()
    const game = await nextGame(api)
    const next = new Date(game.startsAt)
    expect(next.getDay()).toBe(4)
    expect(next.getHours()).toBe(21)
    expect(next.getDate()).toBe(24)
    expect(tally(game)).toEqual({ going: 6, maybe: 2, notGoing: 2, noAnswer: 2, missing: 4, costEachCents: 500 })
    expect(myStatus(game)).toBeNull()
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
    let game = await nextGame(api)
    expect(tally(game)).toMatchObject({ going: 7, missing: 3, noAnswer: 1 })
    expect(myStatus(game)).toBe('going')
    await api.setRsvp('e-next', null)
    game = await nextGame(api)
    expect(tally(game).going).toBe(6)
    expect(myStatus(game)).toBeNull()
  })

  it('turns invited players into guests of the game once they "accept"', async () => {
    let now = SAT
    const { api } = setup(() => now)
    await api.invitePlayers('e-next', ['o-cn', 'o-rm'])
    now = new Date(SAT.getTime() + 10_000)
    const detail = await api.getEvent('e-next')
    expect(detail.going.filter((p) => p.isGuest).map((p) => p.name)).toEqual(['Carlos N.', 'Rafael M.'])
    expect(detail.card.going).toBe(8)
    const { game } = await api.getGame('e-next')
    expect(game.invites?.map((i) => i.status)).toEqual(['accepted', 'accepted'])
    expect(game.guests.map((g) => [g.playerId, g.addedBy?.isMe])).toEqual([['o-cn', true], ['o-rm', true]])
  })

  it('finds players by band, and stops when the game has enough', async () => {
    let now = SAT
    const { api } = setup(() => now)
    const all = await api.findPlayers('e-next')
    expect(all.map((p) => [p.name, p.upToKm])).toEqual([['Carlos N.', 2], ['Rafael M.', 2], ['Sérgio P.', 5], ['Daniel F.', 5], ['Gonçalo R.', 10], ['Vasco L.', 10]])
    // Four places left, six invited: the last two are told it's full.
    expect(await api.invitePlayers('e-next', all.map((p) => p.id))).toBe(6)
    now = new Date(SAT.getTime() + 20_000)
    const { game } = await api.getGame('e-next')
    expect(game.invites?.map((i) => i.status)).toEqual(['accepted', 'accepted', 'accepted', 'accepted', 'full', 'full'])
    await expect(api.findPlayers('e-next')).rejects.toThrow('game_complete')
    // Taken off the list: the place opens, but they aren't found again. The ones who came too late are.
    await api.removeGuest(game.guests[0]!.id)
    expect((await api.findPlayers('e-next')).map((p) => p.name)).toEqual(['Gonçalo R.', 'Vasco L.'])
  })

  it('needs the pitch on the map first', async () => {
    const { api } = setup()
    const { game } = await api.getGame('e-training')
    await expect(api.findPlayers(game.id)).rejects.toThrow('pitch_not_marked')
    await api.markPitch(game.venue.id!, { lat: 38.72, lon: -9.16 })
    expect((await api.getGame('e-training')).game.venue.pin).toEqual({ lat: 38.72, lon: -9.16 })
    expect(await api.findPlayers(game.id)).toHaveLength(6)
  })

  it('a found player pays their own part', async () => {
    let now = SAT
    const { api } = setup(() => now)
    await api.invitePlayers('e-next', ['o-cn'])
    now = new Date(SAT.getTime() + 10_000)
    const { game } = await api.getGame('e-next')
    now = new Date(new Date(game.startsAt).getTime() + 60_000)
    const me = game.players.find((p) => p.isMe)!.id
    const id = await api.recordPayment('e-next', { payerId: me, totalCents: 4000, people: [me, 'o-cn'].map((userId) => ({ userId, plays: true, guests: 0 })) })
    expect((await api.getPayment(id)).payment.shares.find((s) => s.userId === 'o-cn')).toMatchObject({ name: 'Carlos N.', inTeam: false, found: true, amountCents: 2000 })
    expect((await api.remindPayment(id)).people).toBe(1)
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
    expect(await api.getRatings()).toEqual({})
    await expect(api.setSides('e-next', ['a'], ['b'])).rejects.toThrow('not_staff')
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

describe('payments', () => {
  const people = (...ids: string[]) => ids.map((userId) => ({ userId, plays: true, guests: 0 }))

  it('starts with one I paid, one I owe, and a training nobody has written down', async () => {
    const { api } = setup()
    const data = await api.getPayments()
    expect(data.payments.map((p) => [p.payer.name, p.payer.isMe, paymentTally(p).paid, myDebt(p)?.status])).toEqual([['Jogador Demo', true, 7, undefined], ['Tiago R.', false, 8, 'owed']])
    expect(data.payments.map((p) => p.shares.reduce((sum, s) => sum + s.amountCents, 0))).toEqual([5000, 5000])
    expect(data.unpaid.map((g) => [g.id, g.costCents])).toEqual([['e-past-training', 3000]])
    expect(mySummary(data)).toEqual({ oweCents: 500, claimedCents: 0, owedToMeCents: 1000, toConfirm: 1, toRecord: 1 })
  })

  it('records one, to the cent, with guests on whoever brought them', async () => {
    const { api } = setup()
    const id = await api.recordPayment('e-past-training', { payerId: SAMPLE_USER_ID, totalCents: 3000, people: [...people(SAMPLE_USER_ID, 'u-tr', 'u-ma', 'u-hc', 'u-nv'), { userId: 'u-ps', plays: true, guests: 1 }] })
    const { payment } = await api.getPayment(id)
    expect(payment.shares.reduce((sum, s) => sum + s.amountCents, 0)).toBe(3000)
    expect(payment.shares.find((s) => s.userId === 'u-ps')!.amountCents).toBeGreaterThanOrEqual(856)
    expect(payment.shares[0]).toMatchObject({ isMe: true, isPayer: true, status: 'confirmed' })
    expect((await api.getPayments()).unpaid).toEqual([])
    expect((await api.getGame('e-past-training')).game.paymentId).toBe(id)
    await expect(api.recordPayment('e-past-training', { payerId: SAMPLE_USER_ID, totalCents: 3000, people: people('u-tr') })).rejects.toThrow('already_recorded')
  })

  it('refuses what the database would refuse', async () => {
    const { api, store } = setup()
    const input = { payerId: SAMPLE_USER_ID, totalCents: 3000, people: people(SAMPLE_USER_ID, 'u-tr') }
    await expect(api.recordPayment('e-next', input)).rejects.toThrow('game_not_started')
    await expect(api.recordPayment('e-past-training', { ...input, people: people(SAMPLE_USER_ID) })).rejects.toThrow('nobody_to_split')
    await expect(api.recordPayment('e-past-training', { ...input, totalCents: 1 })).rejects.toThrow('bad_expense')
    await expect(api.recordPayment('e-past-training', { ...input, people: people('stranger') })).rejects.toThrow('not_member')
    store.write((s) => void (s.signedInAs = 'u-tr'))
    await expect(api.recordPayment('e-past-training', input)).rejects.toThrow('not_staff')
  })

  it('a member says they paid, and whoever paid the pitch confirms, undoes or refuses it', async () => {
    const { api, store } = setup()
    const actAs = (userId: string) => store.write((s) => void (s.signedInAs = userId))
    const share = async (userId: string) => (await api.getPayment('x-past1')).payment.shares.find((s) => s.userId === userId)!
    actAs('u-ps')
    await expect(api.settleShare((await share('u-ps')).id, 'received')).rejects.toThrow('not_payer')
    expect(await api.claimPayment('x-past1', true)).toBe('claimed_paid')
    actAs(SAMPLE_USER_ID)
    const { id } = await share('u-ps')
    await api.settleShare(id, 'received')
    expect((await share('u-ps')).status).toBe('confirmed')
    await api.settleShare(id, 'undo')
    expect((await share('u-ps')).status).toBe('claimed_paid')
    await api.settleShare(id, 'not_received')
    expect((await share('u-ps')).status).toBe('owed')
    await api.settleShare(id, 'received')
    actAs('u-ps')
    expect(await api.claimPayment('x-past1', false)).toBe('confirmed')
  })

  it("doesn't let the admin confirm their own part, reminds once in 12 hours, and deletes", async () => {
    const { api } = setup()
    const mine = myDebt((await api.getPayment('x-past2')).payment)!
    await expect(api.settleShare(mine.id, 'received')).rejects.toThrow('not_payer')
    expect(await api.remindPayment('x-past1')).toMatchObject({ people: 1 })
    await expect(api.remindPayment('x-past1')).rejects.toThrow('reminded_recently')
    await expect(api.remindPayment('x-past2')).rejects.toThrow('nobody_owes')
    await api.removePayment('x-past1')
    expect((await api.getPayments()).unpaid.map((g) => g.id)).toContain('e-past1')
  })

  it('still opens what was saved before guests were counted on whoever brought them', async () => {
    const { api, store } = setup()
    store.write(({ db }) => {
      db.guests.push({ id: 'g-old', event_id: 'e-past1', name: 'Carlos N.', position: null, user_id: null, added_by: SAMPLE_USER_ID })
      db.shares = db.shares.filter((s) => s.expense_id === 'x-past1' && s.user_id !== SAMPLE_USER_ID).map(({ id, expense_id, user_id, guest_id, amount_cents, status }) => ({ id, expense_id, user_id, guest_id, amount_cents, status }))
      db.shares.push({ id: 's-old', expense_id: 'x-past1', user_id: null, guest_id: 'g-old', amount_cents: 500, status: 'owed' })
    })
    const { payment } = await api.getPayment('x-past1')
    expect(payment.shares.find((s) => s.id === 's-old')).toMatchObject({ name: 'Carlos N.', isPayer: false, plays: true, guests: 0 })
    await api.settleShare('s-old', 'received')
    expect(paymentTally((await api.getPayment('x-past1')).payment)).toMatchObject({ people: 10, paid: 8 })
  })
})

describe('the plan', () => {
  it('takes pretend months and places, and splits them like the pitch', async () => {
    const { api } = setup()
    const before = await api.getTeamPlan()
    expect(before).toMatchObject({ on: true, isAdmin: true, onTrial: true, places: 15, members: 12, packMonths: null })
    await expect(api.payPlan({ months: 3, packs: 0, consent: false })).rejects.toThrow('no_consent')
    await expect(api.payPlan({ months: 0, packs: 1, consent: true })).rejects.toThrow('bad_plan')

    const id = await api.payPlan({ months: 3, packs: 1, consent: true })
    const after = await api.getTeamPlan()
    const { from, to } = newMonths(before.lastDay, 3, dateValue(SAT))
    expect(from).toBe(addDays(before.lastDay!, 1))
    // The places are there at once, even with free days left.
    expect(after).toMatchObject({ onTrial: false, lastDay: to, packs: 1, places: 20, packMonths: 3, packsAhead: 1 })
    expect(after.payments).toMatchObject([{ id, cents: 3900, fromDay: from, toDay: to, isMine: true, expenseId: null }])

    await api.payPlan({ months: 0, packs: 1, consent: true })
    expect(await api.getTeamPlan()).toMatchObject({ places: 25, lastDay: to, payments: [{ cents: 900, months: 0 }, { id }] })
    await expect(api.payPlan({ months: 0, packs: 2, consent: true })).rejects.toThrow('too_many_packs')

    const everyone = (await api.getTeam()).members.map((m) => m.id)
    await expect(api.splitPlan(id, [SAMPLE_USER_ID])).rejects.toThrow('nobody_to_split')
    const expense = await api.splitPlan(id, everyone)
    const { payment } = await api.getPayment(expense)
    expect(payment).toMatchObject({ game: null, plan: { months: 3, packs: 1 }, totalCents: 3900 })
    expect(paymentTally(payment)).toMatchObject({ people: 11, owed: 11, dueCents: 3575 })
    await expect(api.splitPlan(id, everyone)).rejects.toThrow('already_recorded')
    expect((await api.getPayments()).payments.map((p) => p.id)).toContain(expense)
    // Undoing the split leaves the plan paid.
    await api.removePayment(expense)
    expect((await api.getTeamPlan()).payments).toMatchObject([{}, { id, expenseId: null }])
  })

  it('shows members the days, and only the admin the payments', async () => {
    const { api, store } = setup()
    await api.payPlan({ months: 1, packs: 0, consent: true })
    store.write((s) => void (s.signedInAs = 'u-tr'))
    expect(await api.getTeamPlan()).toMatchObject({ isAdmin: false, onTrial: false, payments: null })
    await expect(api.payPlan({ months: 1, packs: 0, consent: true })).rejects.toThrow('not_admin')
  })

  it('keeps up when the sample data moves to a later week', async () => {
    const { api, store } = setup()
    await api.payPlan({ months: 1, packs: 0, consent: true })
    const { lastDay } = await api.getTeamPlan()
    rollForward(store.read(), new Date(SAT.getTime() + 15 * 86_400_000))
    expect(planPeriods(store.read().db, store.read().db.teams[0]!).lastDay >= addDays(lastDay!, 13)).toBe(true)
  })
})

describe('the sides', () => {
  it('keeps them for whoever is going, and gives a saved copy from before M7 the same shape', async () => {
    const { api, store } = setup()
    const before = await api.getGame('e-next')
    expect(before.game.sides).toEqual([])
    const people = peopleGoing(before.game).map((p) => p.id)
    await expect(api.setSides('e-next', people, ['nobody'])).rejects.toThrow('side_empty')
    await api.setSides('e-next', people.slice(0, 4), [...people.slice(4), 'nobody'])
    const now = sidesNow((await api.getGame('e-next')).game)!
    expect(now.bibs.map((p) => p.id)).toEqual(people.slice(0, 4))
    expect(now.no_bibs.map((p) => p.id)).toEqual(people.slice(4))
    expect(now.none.length + now.gone.length).toBe(0)

    const saved = (await api.getGame('e-next')).game.sides
    store.write(({ db }) => {
      const old = (ids: string[]) => ids.map((id) => (db.guests.some((g) => g.id === id) ? `g:${id}` : `u:${id}`))
      db.lineups = db.lineups.map((l) => ({ event_id: l.event_id, bibs: old(l.bibs), no_bibs: old(l.no_bibs), confirmed_at: l.confirmed_at }))
    })
    expect((await api.getGame('e-next')).game.sides).toEqual(saved)
  })

  it('says when someone drops out, a friend by name', async () => {
    const { api } = setup()
    await api.setRsvp('e-next', 'going')
    const guest = await api.addGuest('e-next', 'Zé Teste')
    const { game } = await api.getGame('e-next')
    const people = peopleGoing(game).map((p) => p.id)
    const others = people.filter((id) => id !== guest)
    await api.setSides('e-next', [guest, others[0]!], others.slice(1))
    await api.removeGuest(guest)
    await api.setRsvp('e-next', 'not_going')
    const now = sidesNow((await api.getGame('e-next')).game)!
    expect(now.gone).toContain('Zé Teste')
    expect(now.gone).toHaveLength(2)
    expect(now.mine).toBeUndefined()
  })
})
