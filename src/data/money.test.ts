import { describe, expect, it } from 'vitest'
import { balances, canSettle, mySummary, paymentTally, splitCents, withUnsentClaim, type PaymentVM, type ShareStatus, type ShareVM } from './money'

const member = { isAdmin: false, isCaptain: false, isStaff: false }
const admin = { isAdmin: true, isCaptain: false, isStaff: true }

/** Someone's part: "me" is me. */
const share = (name: string, status: ShareStatus, amountCents = 500, more: Partial<ShareVM> = {}): ShareVM => ({
  id: `s-${name}`, userId: name, name, initials: 'XX', isMe: name === 'me', isPayer: false, inTeam: true, plays: true, guests: 0, amountCents, status, ...more,
})
const paidBy = (name: string, shares: ShareVM[]): PaymentVM => ({
  id: `p-${name}`,
  game: { id: 'g', kind: 'game', startsAt: '2026-12-24T21:00:00Z', venue: 'Campo' },
  totalCents: 5000,
  payer: { id: name, name, isMe: name === 'me', inTeam: true },
  recordedByMe: false,
  remindedAt: null,
  shares: shares.map((s) => ({ ...s, isPayer: s.userId === name })),
})

describe('splitCents', () => {
  it('always adds up to what was paid, and nobody is off by more than a cent', () => {
    for (const total of [1000, 4999, 5000, 5555, 100_000]) {
      for (let people = 1; people <= 30; people++) {
        const parts = splitCents(total, Array<number>(people).fill(1))
        expect(parts.reduce((a, b) => a + b, 0)).toBe(total)
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1)
      }
    }
  })
  it('counts guests as places of whoever brought them', () => {
    expect(splitCents(5000, [1, 2, 7])).toEqual([500, 1000, 3500])
    const parts = splitCents(5000, [4, 3, 1, 2, 2])
    expect(parts.reduce((a, b) => a + b, 0)).toBe(5000)
    expect(parts[0]).toBeGreaterThanOrEqual(1666)
  })
})

describe('where the money stands', () => {
  const mine = paidBy('me', [share('me', 'confirmed'), share('Rui', 'claimed_paid'), share('Eva', 'owed', 1000), share('Gil', 'confirmed')])
  const theirs = paidBy('Rui', [share('Rui', 'confirmed'), share('me', 'owed', 700)])

  it("leaves out the part of whoever paid, because it isn't a debt", () => {
    expect(paymentTally(mine)).toEqual({ people: 3, paid: 1, claimed: 1, owed: 1, dueCents: 2000, paidCents: 500, settled: false })
  })
  it('sums what I owe and what I am owed, without mixing them', () => {
    const unpaid = [0, 5000].map((costCents, i) => ({ id: `u${i}`, kind: 'game' as const, startsAt: '', venue: '', costCents }))
    expect(mySummary({ payments: [mine, theirs], unpaid })).toEqual({ oweCents: 700, claimedCents: 0, owedToMeCents: 1500, toConfirm: 1, toRecord: 1 })
  })
  it('shows both debts when two people owe each other', () => {
    expect(balances([mine, theirs]).map((b) => [b.name, b.owesCents, b.owedCents])).toEqual([['me', 700, 1500], ['Eva', 1000, 0], ['Rui', 500, 700]])
  })
  it('keeps two people apart when neither has an account any more, and joins one with an id by id', () => {
    const gone = paidBy('Rui', [share('Ana', 'owed', 100, { userId: null }), share('Zé', 'owed', 200, { userId: null })])
    expect(balances([gone]).map((b) => b.name)).toEqual(['Zé', 'Ana', 'Rui'])
  })
})

describe('"Já paguei" that is still on this phone', () => {
  const status = (now: ShareStatus, paid: boolean) => withUnsentClaim(paidBy('Rui', [share('me', now), share('Eva', 'owed')]), { paid }).shares.map((s) => s.status)
  it('shows at once, only on my part', () => {
    expect(status('owed', true)).toEqual(['claimed_paid', 'owed'])
    expect(status('claimed_paid', false)).toEqual(['owed', 'owed'])
  })
  it('never covers a payment that was confirmed meanwhile', () => {
    expect(status('confirmed', true)).toEqual(['confirmed', 'owed'])
    expect(status('confirmed', false)).toEqual(['confirmed', 'owed'])
  })
})

describe('who confirms', () => {
  const [me, eva] = [share('me', 'claimed_paid'), share('Eva', 'claimed_paid')]
  it('is whoever paid', () => {
    expect(canSettle(paidBy('me', [eva]), member, eva)).toBe(true)
    expect(canSettle(paidBy('Rui', [me, eva]), member, eva)).toBe(false)
  })
  it('or the admin, but not for their own part while whoever paid is around', () => {
    const payment = paidBy('Rui', [me, eva])
    expect(canSettle(payment, admin, eva)).toBe(true)
    expect(canSettle(payment, admin, me)).toBe(false)
    expect(canSettle({ ...payment, payer: { ...payment.payer, inTeam: false } }, admin, me)).toBe(true)
  })
})
