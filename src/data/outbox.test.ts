import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Answer } from './games'
import { createOutbox, type OutboxStorage, type Vote } from './outbox'
import { RefusedError } from './teams'

const vote = (gameId: string, status: Vote['status'], tappedAt = Date.now(), userId = 'ana'): Vote => ({ userId, gameId, status, tappedAt })

function memory(): OutboxStorage & { saved: Map<string, Vote> } {
  const saved = new Map<string, Vote>()
  const key = (v: Vote) => `${v.userId}:${v.gameId}`
  return { saved, load: async () => [...saved.values()], save: async (v) => void saved.set(key(v), v), remove: async (v) => void saved.delete(key(v)) }
}

function setup(send: (vote: Vote, ago: number) => Promise<Answer>, storage = memory()) {
  const sent: Vote[] = []
  const outbox = createOutbox({ storage, onSent: (v) => void sent.push(v), send })
  return { outbox, storage, sent }
}
const ok = async (v: Vote): Promise<Answer> => ({ status: v.status, late: false })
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

  it('stay on the device without signal, and go out with how long ago they were tapped', async () => {
    let signal = false
    const ages: number[] = []
    const { outbox, storage } = setup(async (v, ago) => {
      if (!signal) return noSignal()
      ages.push(ago)
      return ok(v)
    })
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
    expect(outbox.pending().get('ana:g1')).toMatchObject({ status: 'going', waiting: true })
    expect(storage.saved.size).toBe(1)

    signal = true
    vi.setSystemTime(Date.now() + 3_600_000)
    await outbox.flush()
    expect(ages).toEqual([3_600_000])
    expect(outbox.pending().size).toBe(0)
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
    const arrived: Vote['status'][] = []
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
    const { outbox, storage } = setup(async () => {
      throw new RefusedError('game_started')
    })
    await outbox.start('ana')
    await outbox.add(vote('g1', 'going'))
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
