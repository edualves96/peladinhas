import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Answer } from './games'
import { createOutbox, type GameVote, type OutboxStorage, type PollVote } from './outbox'
import { RefusedError } from './teams'

const vote = (gameId: string, status: GameVote['status'], tappedAt = Date.now(), userId = 'ana'): GameVote => ({ userId, gameId, status, tappedAt })

function memory(): OutboxStorage<GameVote> & { saved: Map<string, GameVote> } {
  const saved = new Map<string, GameVote>()
  const key = (v: GameVote) => `${v.userId}:${v.gameId}`
  return { saved, load: async () => [...saved.values()], save: async (v) => void saved.set(key(v), v), remove: async (v) => void saved.delete(key(v)) }
}

function setup(send: (vote: GameVote) => Promise<Answer>, storage = memory()) {
  const sent: GameVote[] = []
  const refused: GameVote[] = []
  const outbox = createOutbox({ about: (v: GameVote) => v.gameId, storage, onSent: (v) => void sent.push(v), onRefused: (v) => void refused.push(v), send })
  return { outbox, storage, sent, refused }
}
const ok = async (v: GameVote): Promise<Answer> => ({ status: v.status, late: false })
const noSignal = async (): Promise<Answer> => {
  throw new TypeError('Failed to fetch')
}

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') }))
afterEach(() => void vi.useRealTimers())

describe('answers waiting to be sent', () => {
  it('are saved first, then sent, then forgotten', async () => {
    const { outbox, storage, sent } = setup(ok)
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
    expect(sent).toHaveLength(1)
    expect(outbox.pending().size).toBe(0)
    expect(storage.saved.size).toBe(0)
  })

  it('stay on the device without signal, and go out with the time they were tapped', async () => {
    let signal = false
    const { outbox, storage, sent, refused } = setup((v) => (signal ? ok(v) : noSignal()))
    const tappedAt = Date.now()
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
    expect(outbox.pending().get('ana:g1')).toMatchObject({ status: 'going', waiting: true })
    expect(storage.saved.size).toBe(1)

    signal = true
    vi.setSystemTime(Date.now() + 3_600_000)
    await outbox.flush()
    expect(sent[0]!.tappedAt).toBe(tappedAt)
    expect(outbox.pending().size).toBe(0)
    expect(refused).toHaveLength(0)
  })

  it('survive closing the app', async () => {
    const storage = memory()
    const before = setup(noSignal, storage)
    await before.outbox.start('ana')
    await before.outbox.add(vote('g1', 'maybe'))
    before.outbox.stop()

    const after = setup(ok, storage)
    await after.outbox.start('ana')
    expect(after.sent.map((v) => v.status)).toEqual(['maybe'])
    expect(storage.saved.size).toBe(0)
  })

  it('try again on their own after a while', async () => {
    let signal = false
    const { outbox, sent } = setup((v) => (signal ? ok(v) : noSignal()))
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
    signal = true
    await vi.advanceTimersByTimeAsync(30_000)
    expect(sent).toHaveLength(1)
  })

  it('keep only the last answer for each game, even if it comes while the first is on its way', async () => {
    const release: (() => void)[] = []
    const arrived: GameVote['status'][] = []
    const { outbox, storage } = setup(async (v) => {
      await new Promise<void>((resolve) => release.push(resolve))
      arrived.push(v.status)
      return ok(v)
    })
    await outbox.start('ana')
    const first = outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(0)
    void outbox.add(vote('g1', 'not_going', Date.now() + 1))
    await vi.advanceTimersByTimeAsync(0)
    release[0]!()
    await vi.advanceTimersByTimeAsync(0)
    expect(outbox.pending().get('ana:g1')?.status).toBe('not_going')
    release[1]!()
    await first
    await vi.advanceTimersByTimeAsync(0)
    expect(arrived).toEqual(['going', 'not_going'])
    expect(outbox.pending().size).toBe(0)
    expect(storage.saved.size).toBe(0)
  })

  it('are given up only when the server says no, and say why', async () => {
    const { outbox, storage, sent, refused } = setup(async () => {
      throw new RefusedError('game_started')
    })
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
    expect(sent).toHaveLength(0)
    expect(refused).toHaveLength(1)
    expect(outbox.pending().size).toBe(0)
    expect(storage.saved.size).toBe(0)
    expect(outbox.refusal('ana', 'g1')).toBe('game_started')
  })

  it("don't block each other: one the server can't handle leaves the rest free to go", async () => {
    const { outbox, sent } = setup((v) => (v.gameId === 'g1' ? noSignal() : ok(v)))
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
    await outbox.add(vote('g2', 'going'))
    expect(sent.map((v) => v.gameId)).toEqual(['g2'])
  })

  it('say they are waiting when the connection hangs', async () => {
    const { outbox } = setup(() => new Promise(() => undefined))
    await outbox.start('ana')
    void outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(outbox.pending().get('ana:g1')?.waiting).toBe(false)
    await vi.advanceTimersByTimeAsync(1500)
    expect(outbox.pending().get('ana:g1')?.waiting).toBe(true)
  })

  it("never go out under someone else's login", async () => {
    const storage = memory()
    const before = setup(noSignal, storage)
    await before.outbox.start('ana')
    await before.outbox.add(vote('g1', 'going'))
    before.outbox.stop()

    const after = setup(ok, storage)
    await after.outbox.start('bruno')
    expect(after.sent).toHaveLength(0)
    expect(storage.saved.size).toBe(1)
    after.outbox.clear('ana')
    await vi.advanceTimersByTimeAsync(0)
    expect(storage.saved.size).toBe(0)
  })
})

describe('votes in polls', () => {
  it('wait in the same way, and leave when the poll closed first', async () => {
    let signal = false
    const saved = new Map<string, PollVote>()
    const outbox = createOutbox({
      about: (v: PollVote) => v.pollId,
      storage: { load: async () => [...saved.values()], save: async (v) => void saved.set(v.pollId, v), remove: async (v) => void saved.delete(v.pollId) },
      send: async (v) => {
        if (!signal) throw new TypeError('Failed to fetch')
        if (v.pollId === 'closed') throw new RefusedError('poll_closed')
        return v.optionId
      },
      onSent: () => undefined,
    })
    await outbox.start('ana')
    await outbox.add({ userId: 'ana', pollId: 'open', optionId: 'a', tappedAt: Date.now() })
    await outbox.add({ userId: 'ana', pollId: 'closed', optionId: 'b', tappedAt: Date.now() })
    expect(outbox.pending().get('ana:open')).toMatchObject({ optionId: 'a', waiting: true })
    expect(saved.size).toBe(2)

    signal = true
    await outbox.flush()
    expect(outbox.pending().size).toBe(0)
    expect(saved.size).toBe(0)
    expect(outbox.refusal('ana', 'open')).toBeNull()
    expect(outbox.refusal('ana', 'closed')).toBe('poll_closed')
  })
})

/**
 * Like the real one (set_rsvp, vote_poll, claim_share): it dates an answer by when it arrives, less how long ago the
 * app says it was tapped, and ignores one older than what it has. trips: how long each request takes to get there, and
 * to come back. Without a way back, the answer is kept but the app never hears about it.
 */
function slowServer(trips: { there: number; back: number | null }[]) {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const server = {
    kept: null as { status: GameVote['status']; at: number } | null,
    arrived(status: GameVote['status'], at: number) {
      if (!server.kept || server.kept.at <= at) server.kept = { status, at }
    },
    async send(v: GameVote): Promise<Answer> {
      const age = Math.max(0, Date.now() - v.tappedAt)
      const { there, back } = trips.shift() ?? { there: 50, back: 50 }
      await wait(there)
      server.arrived(v.status, Date.now() - age)
      if (back === null) {
        await wait(10_000 - there)
        throw new DOMException('signal timed out', 'TimeoutError')
      }
      await wait(back)
      return { status: server.kept!.status, late: false }
    },
  }
  return server
}

describe('changing your mind quickly', () => {
  it.each([
    { gap: 0, there: 900, back: 50 },
    { gap: 400, there: 900, back: 50 },
    { gap: 400, there: 3000, back: 3000 },
    { gap: 1200, there: 900, back: 900 },
    { gap: 5000, there: 900, back: 50 },
  ])('the last tap counts: $gap ms later, when the first takes $there ms to arrive and $back ms to come back', async ({ gap, there, back }) => {
    const server = slowServer([{ there, back }, { there: 50, back: 50 }])
    const { outbox, storage } = setup(server.send)
    await outbox.start('ana')
    void outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(gap)
    void outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(server.kept?.status).toBe('going')
    expect(outbox.pending().size).toBe(0)
    expect(storage.saved.size).toBe(0)
  })

  it('the last of three taps counts too', async () => {
    const server = slowServer([{ there: 900, back: 50 }, { there: 700, back: 50 }, { there: 20, back: 20 }])
    const { outbox } = setup(server.send)
    await outbox.start('ana')
    void outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(300)
    void outbox.add(vote('g1', 'not_going'))
    await vi.advanceTimersByTimeAsync(750)
    void outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(server.kept?.status).toBe('going')
  })

  it('the last tap counts when the first got there but the app never heard back', async () => {
    const server = slowServer([{ there: 4000, back: null }])
    const { outbox } = setup(server.send)
    await outbox.start('ana')
    void outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(400)
    void outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(server.kept?.status).toBe('going')
  })

  it('the last tap counts when the app closes before sending it', async () => {
    const storage = memory()
    const server = slowServer([{ there: 900, back: 50 }])
    let open = true
    const before = setup((v) => (open ? server.send(v) : noSignal()), storage)
    await before.outbox.start('ana')
    void before.outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(400)
    void before.outbox.add(vote('g1', 'going'))
    open = false
    await vi.advanceTimersByTimeAsync(1000)
    before.outbox.stop()

    const after = setup(server.send, storage)
    void after.outbox.start('ana')
    await vi.advanceTimersByTimeAsync(1000)
    expect(server.kept?.status).toBe('going')
  })

  it('the last tap counts when the app is closed with the first still on its way', async () => {
    const storage = memory()
    const server = slowServer([{ there: 4000, back: 3_600_000 }])
    const before = setup(server.send, storage)
    await before.outbox.start('ana')
    void before.outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(400)
    void before.outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(5600)
    before.outbox.stop()
    expect(server.kept?.status).toBe('maybe')

    const after = setup(server.send, storage)
    void after.outbox.start('ana')
    await vi.advanceTimersByTimeAsync(1000)
    expect(server.kept?.status).toBe('going')
    expect(storage.saved.size).toBe(0)
  })

  it('a phone locked halfway for hours leaves what was answered meanwhile on another one', async () => {
    const server = slowServer([{ there: 900, back: 3 * 3_600_000 }])
    const { outbox, sent } = setup(server.send)
    await outbox.start('ana')
    void outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(400)
    void outbox.add(vote('g1', 'going'))
    await vi.advanceTimersByTimeAsync(3_600_000)
    server.arrived('not_going', Date.now())
    await vi.advanceTimersByTimeAsync(3 * 3_600_000)
    expect(sent).toHaveLength(2)
    expect(server.kept?.status).toBe('not_going')
  })

  it('the time shown is still the time of the tap', async () => {
    const { outbox } = setup(() => new Promise(() => undefined))
    await outbox.start('ana')
    void outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(400)
    const tappedAt = Date.now()
    void outbox.add(vote('g1', 'going'))
    expect(outbox.pending().get('ana:g1')).toMatchObject({ status: 'going', tappedAt })
  })

  it("doesn't make an old answer look new: what was tapped later on another phone stays", async () => {
    const server = slowServer([{ there: 900, back: 50 }])
    let signal = true
    const { outbox, sent } = setup((v) => (signal ? server.send(v) : noSignal()))
    await outbox.start('ana')
    void outbox.add(vote('g1', 'maybe'))
    await vi.advanceTimersByTimeAsync(400)
    void outbox.add(vote('g1', 'going'))
    signal = false
    await vi.advanceTimersByTimeAsync(60_000)
    // Ten minutes later they answer on the computer, and only then does the phone get signal.
    await vi.advanceTimersByTimeAsync(600_000)
    server.arrived('not_going', Date.now())
    await vi.advanceTimersByTimeAsync(60_000)
    signal = true
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sent).toHaveLength(2)
    expect(server.kept?.status).toBe('not_going')
  })
})
