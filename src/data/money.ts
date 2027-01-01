import type { GameKind, GameVM, PlayerVM } from './games'
import type { Reminder } from './polls'
import type { Role } from './teams'

// What the payment screens read and do. As with teams, games and polls, two sources implement it: the
// real database (liveMoney.ts) and the demo (demo.ts). The app only keeps track: no money moves through it.

/** Still to pay, says they've paid, or whoever paid the pitch has the money. */
export type ShareStatus = 'owed' | 'claimed_paid' | 'confirmed'

export interface ShareVM {
  id: string
  /** Null once their account is deleted. */
  userId: string | null
  /** As it was that day, so a debt still says whose it is after they leave the team. */
  name: string
  initials: string
  isMe: boolean
  /** Whoever paid the pitch. Their own part was never owed. */
  isPayer: boolean
  inTeam: boolean
  /** Not in the team, but found for this game. Missing in copies saved before M6. */
  found?: boolean
  plays: boolean
  /** Guests they brought, and so pay for. */
  guests: number
  amountCents: number
  status: ShareStatus
}

export interface PaymentVM {
  id: string
  /** Null when what was paid is the team's plan, and not a pitch. */
  game: { id: string; kind: GameKind; startsAt: string; venue: string } | null
  /** Missing in copies saved before M8. */
  plan?: { months: number; packs: number; paidAt: string } | null
  totalCents: number
  /** The id is null once their account is deleted. */
  payer: { id: string | null; name: string; isMe: boolean; inTeam: boolean }
  /** Whoever wrote it down can also delete it. */
  recordedByMe: boolean
  /** When "Lembrar" was last used. */
  remindedAt: string | null
  /** Everyone the cost was split between, me first. Whoever paid is only here if they're one of them. */
  shares: ShareVM[]
}

export interface PaymentDetailVM {
  team: { id: string; name: string }
  role: Role
  payment: PaymentVM
}

/** A game that has started and has no payment yet. */
export interface UnpaidGameVM {
  id: string
  kind: GameKind
  startsAt: string
  venue: string
  costCents: number
}

export interface PaymentsVM {
  team: { id: string; name: string }
  role: Role
  /** The latest game first. */
  payments: PaymentVM[]
  /** From the last 30 days, the latest first. */
  unpaid: UnpaidGameVM[]
}

export interface PaymentInput {
  payerId: string
  totalCents: number
  people: { userId: string; plays: boolean; guests: number }[]
}

/** "not_received" is the answer to a "Já paguei" when the money didn't arrive. */
export type SettleAction = 'received' | 'undo' | 'not_received'

export interface MoneyApi {
  /** Payments of the chosen team, or of the first one when none is chosen. */
  getPayments(teamId: string | null): Promise<PaymentsVM>
  /** Any payment I can see, whichever team is on screen. */
  getPayment(paymentId: string): Promise<PaymentDetailVM>
  record(gameId: string, input: PaymentInput): Promise<string>
  remove(paymentId: string): Promise<void>
  /** "Já paguei", or taking it back. `tappedAt` is by this device's clock. Returns how my part stands now. */
  claim(paymentId: string, paid: boolean, tappedAt: number): Promise<ShareStatus>
  settle(shareId: string, action: SettleAction): Promise<void>
  remind(paymentId: string): Promise<Reminder>
}

export const MAX_GUESTS_EACH = 20
/** How long a game without a payment stays on the list. */
export const UNPAID_FOR_MS = 30 * 24 * 60 * 60 * 1000

/**
 * What each one pays, in cents, for the number of places each has. Always adds up to the total, and
 * nobody pays more than a cent above anyone else per place. record_expense() in the database does the same sum.
 */
export function splitCents(totalCents: number, places: number[]): number[] {
  const all = places.reduce((sum, n) => sum + n, 0)
  let upTo = 0
  return places.map((n) => {
    const before = Math.floor((totalCents * upTo) / all)
    upTo += n
    return Math.floor((totalCents * upTo) / all) - before
  })
}

/**
 * Who shares what a game cost: whoever said "Vou", with the guests they brought. `plays` and `guests` are what was changed by
 * hand, by person. The form and The Coach's card both use this, so they always split it the same way.
 */
export function whoShares(game: Pick<GameVM, 'players' | 'guests'>, payerId: string, plays: Readonly<Record<string, boolean>> = {}, guests: Readonly<Record<string, number>> = {}) {
  // A player found nearby pays their own part. Someone's friend is paid for by who brought them, or by
  // whoever paid the pitch when that person has left the team.
  const found = game.guests.flatMap((g): PlayerVM[] => (g.playerId ? [{ id: g.playerId, name: g.name, initials: g.initials, position: null, isMe: false, isCaptain: false, status: 'going', late: false }] : []))
  const friends = game.guests.filter((g) => !g.playerId)
  const everyone = [...game.players, ...found.filter((f) => !game.players.some((p) => p.id === f.id))]
  const playsOf = (p: PlayerVM) => plays[p.id] ?? p.status === 'going'
  const guestsOf = (p: PlayerVM) => guests[p.id] ?? Math.min(MAX_GUESTS_EACH, friends.filter((g) => (g.addedBy ? g.addedBy.id === p.id : p.id === payerId)).length)
  const people = everyone.map((p) => ({ userId: p.id, plays: playsOf(p), guests: guestsOf(p) })).filter((p) => p.plays || p.guests > 0)
  return { everyone, friends, playsOf, guestsOf, people, places: people.reduce((n, p) => n + Number(p.plays) + p.guests, 0) }
}

export const byMeName = (a: ShareVM, b: ShareVM) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name, 'pt')
/** The day of the game, or the day the plan was paid. */
export const paymentDate = ({ game, plan }: PaymentVM) => game?.startsAt ?? plan?.paidAt ?? ''
export const latestFirst = (a: PaymentVM, b: PaymentVM) => paymentDate(b).localeCompare(paymentDate(a))

/** My part, if I owe or owed one. Not when I'm the one who paid the pitch. */
export const myDebt = (payment: PaymentVM) => payment.shares.find((s) => s.isMe && !s.isPayer) ?? null

export function paymentTally(payment: PaymentVM) {
  const debts = payment.shares.filter((s) => !s.isPayer)
  const cents = (list: ShareVM[]) => list.reduce((sum, s) => sum + s.amountCents, 0)
  const paid = debts.filter((s) => s.status === 'confirmed')
  return {
    people: debts.length,
    paid: paid.length,
    claimed: debts.filter((s) => s.status === 'claimed_paid').length,
    owed: debts.filter((s) => s.status === 'owed').length,
    dueCents: cents(debts),
    paidCents: cents(paid),
    settled: paid.length === debts.length,
  }
}

/** Whoever still owes and can get a reminder: people in the team, and players found for this game. */
export const canBeReminded = (share: ShareVM) => share.status === 'owed' && !share.isMe && !!share.userId && (share.inTeam || !!share.found)

/** The same rules as the database, so the screen only offers what will work. */
export const canSettle = (payment: PaymentVM, role: Role, share: ShareVM) =>
  !share.isPayer && (payment.payer.isMe || (role.isAdmin && !(share.isMe && payment.payer.inTeam)))
export const canRemind = (payment: PaymentVM, role: Role) => payment.payer.isMe || role.isStaff
export const canRemove = (payment: PaymentVM, role: Role) => payment.payer.isMe || payment.recordedByMe || role.isStaff

/** What still has to be done, for Início and the top of Pagamentos. */
export function mySummary({ payments, unpaid }: Pick<PaymentsVM, 'payments' | 'unpaid'>) {
  const mine = payments.map(myDebt).filter((s) => s !== null)
  const toMe = payments.filter((p) => p.payer.isMe).flatMap((p) => p.shares.filter((s) => !s.isPayer))
  const cents = (list: ShareVM[]) => list.reduce((sum, s) => sum + s.amountCents, 0)
  return {
    oweCents: cents(mine.filter((s) => s.status === 'owed')),
    claimedCents: cents(mine.filter((s) => s.status === 'claimed_paid')),
    owedToMeCents: cents(toMe.filter((s) => s.status !== 'confirmed')),
    toConfirm: toMe.filter((s) => s.status === 'claimed_paid').length,
    toRecord: unpaid.filter((g) => g.costCents > 0).length,
  }
}

export interface BalanceVM {
  key: string
  name: string
  isMe: boolean
  inTeam: boolean
  found: boolean
  owesCents: number
  owedCents: number
}

/** What each person still owes and is still owed. Kept apart: if two people owe each other, both show. */
export function balances(payments: PaymentVM[]): BalanceVM[] {
  const all = new Map<string, BalanceVM>()
  const of = (id: string | null, { name, isMe, inTeam, found = false }: { name: string; isMe: boolean; inTeam: boolean; found?: boolean }) => {
    const key = id ?? `name:${name}`
    const known = all.get(key) ?? { key, name, isMe, inTeam, found, owesCents: 0, owedCents: 0 }
    all.set(key, known)
    return known
  }
  for (const payment of payments) {
    for (const s of payment.shares) {
      if (s.isPayer || s.status === 'confirmed') continue
      of(s.userId, s).owesCents += s.amountCents
      of(payment.payer.id, payment.payer).owedCents += s.amountCents
    }
  }
  return [...all.values()].sort((a, b) => Number(b.isMe) - Number(a.isMe) || b.owesCents - a.owesCents || a.name.localeCompare(b.name, 'pt'))
}

/** My part as the server says it is. */
export function withMyStatus(payment: PaymentVM, status: ShareStatus): PaymentVM {
  return { ...payment, shares: payment.shares.map((s) => (s.isMe && !s.isPayer ? { ...s, status } : s)) }
}

/** The same for a "Já paguei" that hasn't reached the server. It never covers a payment that's been confirmed. */
export const withUnsentClaim = (payment: PaymentVM, claim: { paid: boolean } | undefined): PaymentVM =>
  claim && myDebt(payment)?.status !== 'confirmed' ? withMyStatus(payment, claim.paid ? 'claimed_paid' : 'owed') : payment
