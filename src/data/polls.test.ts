import { describe, expect, it } from 'vitest'
import { byClosing, isClosed, pollTally, withMyVote, withUnsentVote, type PollVM } from './polls'

const NOW = new Date('2026-12-23T12:00:00Z').getTime()
const voter = (id: string, optionId: string | null) => ({ id, name: id, initials: id[0]!, isMe: id === 'ana', optionId })
const poll = (over: Partial<PollVM> = {}): PollVM => ({
  id: 'p', question: 'Que dia?', author: null, closesAt: '2026-12-24T12:00:00Z', remindedAt: null,
  options: [{ id: 'fri', label: 'Sexta' }, { id: 'sat', label: 'Sábado' }],
  voters: [voter('ana', null), voter('bruno', 'fri'), voter('carla', 'fri'), voter('diogo', 'sat')],
  ...over,
})

describe('polls', () => {
  it('count votes, and who is missing', () => {
    const { voted, total, left, mine, options } = pollTally(poll())
    expect({ voted, total, left, mine }).toEqual({ voted: 3, total: 4, left: 1, mine: null })
    expect(options.map((o) => [o.count, o.pct])).toEqual([[2, 67], [1, 33]])
  })

  it('have no percentages before the first vote', () => {
    expect(pollTally(poll({ voters: [voter('ana', null)] })).options.map((o) => o.pct)).toEqual([0, 0])
  })

  it('show my vote before it reaches the server, and only mine', () => {
    const voted = withMyVote(poll(), 'sat')
    expect(pollTally(voted)).toMatchObject({ voted: 4, left: 0, mine: 'sat' })
    expect(pollTally(withMyVote(voted, null))).toMatchObject({ voted: 3, left: 1, mine: null })
  })

  it('never add an unsent vote to a result that is already final', () => {
    const closed = poll({ closesAt: '2026-12-23T11:00:00Z' })
    expect(withUnsentVote(poll(), { optionId: 'sat' }, NOW)).toEqual(withMyVote(poll(), 'sat'))
    expect(withUnsentVote(closed, { optionId: 'sat' }, NOW)).toBe(closed)
    expect(withUnsentVote(poll(), undefined, NOW)).toEqual(poll())
  })

  it('close at their time', () => {
    expect(isClosed(poll(), new Date('2026-12-24T11:59:59Z').getTime())).toBe(false)
    expect(isClosed(poll(), new Date('2026-12-24T12:00:00Z').getTime())).toBe(true)
  })

  it('come with the first to close on top, and closed ones last', () => {
    const ends = { later: '2026-12-30T12:00:00Z', old: '2026-12-20T12:00:00Z', soon: '2026-12-24T12:00:00Z', recent: '2026-12-22T12:00:00Z' }
    const list = Object.entries(ends).map(([id, closesAt]) => poll({ id, closesAt }))
    expect(list.sort(byClosing(NOW)).map((p) => p.id)).toEqual(['soon', 'later', 'recent', 'old'])
  })
})
