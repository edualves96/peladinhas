import { createStore, del, set, values } from 'idb-keyval'
import { RefusedError } from './teams'
import type { RsvpStatus } from './games'

// Answers waiting to be sent, to games, to polls and about payments: one outbox for each. Every answer goes through
// here, with or without signal: it's saved on the device first, shown at once, and deleted when the
// server has it. Only the latest answer about each game, poll or payment is kept.

/** How long an answer's request may take before the app gives up on it and tries again later. */
export const GIVE_UP_AFTER_MS = 10_000

export interface Vote {
  userId: string
  /** When they tapped, by this device's clock. Only ever compared with this same clock. */
  tappedAt: number
  /**
   * Only for an answer tapped while the one before it was still on its way: the time to send it with. The server dates
   * an answer by its tap plus the trip there, so after a slow trip the first would look newer than a quick second.
   * No trip is longer than GIVE_UP_AFTER_MS, so that much after the tap is always enough, and an answer that goes out
   * hours later still doesn't look new.
   */
  countsFrom?: number
}

export interface GameVote extends Vote {
  gameId: string
  status: RsvpStatus | null
}

export interface PollVote extends Vote {
  pollId: string
  optionId: string | null
}

/** "Já paguei", or taking it back. */
export interface PaidClaim extends Vote {
  paymentId: string
  paid: boolean
}

export type Pending<V extends Vote> = V & {
  /** True once it's clear it isn't going through right now. False while a normal send is under way. */
  waiting: boolean
}

export interface OutboxStorage<V extends Vote> {
  load(): Promise<V[]>
  save(vote: V): Promise<void>
  remove(vote: V): Promise<void>
}

interface OutboxOptions<V extends Vote, TAnswer> {
  /** Which game, poll or payment it's about. */
  about(vote: V): string
  storage: OutboxStorage<V>
  /** Sends it with `tappedAt` as the time it counts from. Returns the answer that counts now. */
  send(vote: V): Promise<TAnswer>
  /** Called before the vote is dropped, so the screen never flickers back to the old answer. */
  onSent(vote: V, answer: TAnswer): void | Promise<void>
  /** The server said no: what's on screen is out of date, such as a game that was cancelled or a team that was paused. */
  onRefused?: (vote: V) => void
  online?: () => boolean
  slowAfterMs?: number
  retryAfterMs?: number
}

export const outboxKey = (userId: string, about: string) => `${userId}:${about}`

/** The server said no for good. Anything else (no signal, server down, login expired) is worth another try. */
const isFinal = (error: unknown): error is RefusedError => error instanceof RefusedError && error.code !== 'not_signed_in'

export function createOutbox<V extends Vote, TAnswer>({ about, storage, send, onSent, onRefused, online = () => true, slowAfterMs = 2000, retryAfterMs = 30_000 }: OutboxOptions<V, TAnswer>) {
  const keyOf = (vote: V) => outboxKey(vote.userId, about(vote))
  const votes = new Map<string, V>()
  const waiting = new Set<string>()
  const refusals = new Map<string, string>()
  const listeners = new Set<() => void>()
  let pending: ReadonlyMap<string, Pending<V>> = new Map()
  let userId: string | null = null
  let running: Promise<void> | null = null
  let onItsWay: string | null = null
  let again = false
  let retry: ReturnType<typeof setTimeout> | undefined

  function changed() {
    pending = new Map([...votes].map(([key, vote]) => [key, { ...vote, waiting: waiting.has(key) }]))
    for (const listener of listeners) listener()
  }

  function markWaiting(vote: V) {
    if (votes.get(keyOf(vote)) !== vote) return
    waiting.add(keyOf(vote))
    changed()
  }

  /** Unless they've answered again meanwhile: then the newer answer still has to go. */
  function drop(vote: V) {
    if (votes.get(keyOf(vote)) !== vote) return
    votes.delete(keyOf(vote))
    waiting.delete(keyOf(vote))
    void storage.remove(vote).catch(() => undefined)
    changed()
  }

  async function sendOne(vote: V) {
    const slow = setTimeout(() => markWaiting(vote), slowAfterMs)
    onItsWay = keyOf(vote)
    try {
      const answer = await send({ ...vote, tappedAt: vote.countsFrom ?? vote.tappedAt })
      await onSent(vote, answer)
      drop(vote)
    } catch (error) {
      if (isFinal(error)) {
        if (votes.get(keyOf(vote)) === vote) refusals.set(keyOf(vote), error.code)
        drop(vote)
        onRefused?.(vote)
      } else {
        markWaiting(vote)
      }
    } finally {
      onItsWay = null
      clearTimeout(slow)
    }
  }

  async function sendAll() {
    // One at a time, so two quick taps on the same thing arrive in order.
    const tried = new Set<V>()
    for (;;) {
      const next = [...votes.values()].find((v) => v.userId === userId && !tried.has(v))
      if (!next) return
      tried.add(next)
      await sendOne(next)
    }
  }

  function flush(): Promise<void> {
    if (running) {
      again = true
      return running
    }
    clearTimeout(retry)
    running = sendAll().finally(() => {
      running = null
      if (again) {
        again = false
        void flush()
      } else if ([...votes.values()].some((v) => v.userId === userId)) {
        retry = setTimeout(() => void flush(), retryAfterMs)
      }
    })
    return running
  }

  return {
    /** Sends what this person left unsent, from this or an earlier visit. */
    async start(id: string) {
      userId = id
      const saved = await storage.load().catch((): V[] => [])
      for (const vote of saved) {
        const known = votes.get(keyOf(vote))
        if (known && known.tappedAt >= vote.tappedAt) continue
        votes.set(keyOf(vote), vote)
        waiting.add(keyOf(vote))
      }
      changed()
      await flush()
    },
    stop() {
      userId = null
      clearTimeout(retry)
    },
    async add(tapped: V) {
      const key = keyOf(tapped)
      const vote: V = onItsWay === key ? { ...tapped, countsFrom: tapped.tappedAt + GIVE_UP_AFTER_MS } : tapped
      votes.set(key, vote)
      refusals.delete(key)
      if (online()) waiting.delete(key)
      else waiting.add(key)
      changed()
      // Without storage (private mode) the answer still goes out, as long as the app stays open.
      await storage.save(vote).catch(() => undefined)
      await flush()
    },
    /** Forgets this person's unsent answers. */
    clear(id: string) {
      for (const vote of [...votes.values()]) if (vote.userId === id) drop(vote)
    },
    flush,
    pending: () => pending,
    /** Why the last answer about this game, poll or payment didn't count, if the server said no. */
    refusal: (id: string, aboutId: string) => refusals.get(outboxKey(id, aboutId)) ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/**
 * Kept apart from the saved copy of the screens, which can be thrown away at any time. Each kind of
 * answer has a database of its own on the device, because this library can't add to one that exists.
 */
function deviceStorage<V extends Vote>(database: string, about: (vote: V) => string): OutboxStorage<V> {
  const store = createStore(database, 'votes')
  const keyOf = (vote: V) => outboxKey(vote.userId, about(vote))
  return {
    load: () => values<V>(store),
    save: (vote) => set(keyOf(vote), vote, store),
    remove: (vote) => del(keyOf(vote), store),
  }
}

const aboutGame = (vote: GameVote) => vote.gameId
const aboutPoll = (vote: PollVote) => vote.pollId
const aboutPayment = (claim: PaidClaim) => claim.paymentId
/** Where each kind is kept. Phones may have unsent answers in here: never change a name or what's inside. Something new has to be optional. */
export const gameVotes = () => ({ about: aboutGame, storage: deviceStorage('5aside-outbox', aboutGame) })
export const pollVotes = () => ({ about: aboutPoll, storage: deviceStorage('5aside-outbox-polls', aboutPoll) })
export const paidClaims = () => ({ about: aboutPayment, storage: deviceStorage('5aside-outbox-payments', aboutPayment) })
