import { createStore, del, set, values } from 'idb-keyval'
import { RefusedError } from './teams'
import type { Answer, RsvpStatus } from './games'

// Answers waiting to be sent. Every answer goes through here, with or without signal: it's saved
// on the device first, shown at once, and deleted when the server has it. Only the latest answer
// for each game is kept.

export interface Vote {
  userId: string
  gameId: string
  status: RsvpStatus | null
  /** When they tapped, by this device's clock. Only ever compared with this same clock. */
  tappedAt: number
}

export interface PendingVote extends Vote {
  /** True once it's clear it isn't going through right now. False while a normal send is under way. */
  waiting: boolean
}

export interface OutboxStorage {
  load(): Promise<Vote[]>
  save(vote: Vote): Promise<void>
  remove(vote: Vote): Promise<void>
}

interface OutboxOptions {
  storage: OutboxStorage
  send(vote: Vote, tappedMsAgo: number): Promise<Answer>
  /** Called before the vote is dropped, so the screen never flickers back to the old answer. */
  onSent(vote: Vote, answer: Answer): void | Promise<void>
  online?: () => boolean
  now?: () => number
  slowAfterMs?: number
  retryAfterMs?: number
}

const keyOf = (vote: { userId: string; gameId: string }) => `${vote.userId}:${vote.gameId}`

/** The server said no for good. Anything else (no signal, server down, login expired) is worth another try. */
const isFinal = (error: unknown): error is RefusedError => error instanceof RefusedError && error.code !== 'not_signed_in'

export function createOutbox({ storage, send, onSent, online = () => true, now = Date.now, slowAfterMs = 2000, retryAfterMs = 30_000 }: OutboxOptions) {
  const votes = new Map<string, Vote>()
  const waiting = new Set<string>()
  const refusals = new Map<string, string>()
  const listeners = new Set<() => void>()
  let pending: ReadonlyMap<string, PendingVote> = new Map()
  let userId: string | null = null
  let running: Promise<void> | null = null
  let again = false
  let retry: ReturnType<typeof setTimeout> | undefined

  function changed() {
    pending = new Map([...votes].map(([key, vote]) => [key, { ...vote, waiting: waiting.has(key) }]))
    for (const listener of listeners) listener()
  }

  function markWaiting(vote: Vote) {
    if (votes.get(keyOf(vote)) !== vote) return
    waiting.add(keyOf(vote))
    changed()
  }

  /** Unless they've answered again meanwhile: then the newer answer still has to go. */
  function drop(vote: Vote) {
    if (votes.get(keyOf(vote)) !== vote) return
    votes.delete(keyOf(vote))
    waiting.delete(keyOf(vote))
    void storage.remove(vote).catch(() => undefined)
    changed()
  }

  async function sendOne(vote: Vote) {
    const slow = setTimeout(() => markWaiting(vote), slowAfterMs)
    try {
      const answer = await send(vote, Math.max(0, now() - vote.tappedAt))
      await onSent(vote, answer)
      drop(vote)
    } catch (error) {
      if (isFinal(error)) {
        if (votes.get(keyOf(vote)) === vote) refusals.set(keyOf(vote), error.code)
        drop(vote)
      } else {
        markWaiting(vote)
      }
    } finally {
      clearTimeout(slow)
    }
  }

  async function sendAll() {
    // One at a time, so two quick taps on the same game arrive in order.
    const tried = new Set<Vote>()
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
      const saved = await storage.load().catch(() => [])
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
    async add(vote: Vote) {
      const key = keyOf(vote)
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
    /** Why the last answer to this game didn't count, if the server said no. */
    refusal: (id: string, gameId: string) => refusals.get(keyOf({ userId: id, gameId })) ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** Kept apart from the saved copy of the screens, which can be thrown away at any time. */
export function deviceStorage(): OutboxStorage {
  const store = createStore('5aside-outbox', 'votes')
  return {
    load: () => values<Vote>(store),
    save: (vote) => set(keyOf(vote), vote, store),
    remove: (vote) => del(keyOf(vote), store),
  }
}
