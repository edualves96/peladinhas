import { describe, expect, it } from 'vitest'
import { answering, type GameVM } from './games'
import type { MatchResultVM } from './matches'

describe('answering', () => {
  const startsAt = '2026-12-28T10:41:00Z'
  const endsAt = '2026-12-28T11:41:00Z'
  const during = Date.parse('2026-12-28T10:50:00Z')
  const game = (more: Partial<GameVM> = {}) => ({ startsAt, endsAt, deadline: '2026-12-27T10:41:00Z', cancelled: false, ...more }) as GameVM
  const match = (score?: Partial<MatchResultVM>) => game({ match: { opponent: 'Domingueiros', linked: true, city: null, captain: null, score: score as MatchResultVM | undefined } })

  it('goes by the clock', () => {
    expect(answering(game(), Date.parse('2026-12-27T10:00:00Z'))).toBe('open')
    expect(answering(game(), Date.parse('2026-12-27T11:00:00Z'))).toBe('late')
    expect(answering(game(), during)).toBe('started')
    expect(answering(game(), Date.parse(endsAt))).toBe('over')
    expect(answering(game({ cancelled: true }), during)).toBe('cancelled')
  })

  it('ends a match when my team closes it, before its time is up', () => {
    expect(answering(match(), during)).toBe('started')
    expect(answering(match({ state: 'waiting', mine: true }), during)).toBe('over')
    expect(answering(match({ state: 'disputed', mine: true }), during)).toBe('over')
    expect(answering(match({ state: 'final', mine: true }), during)).toBe('over')
  })

  it("isn't ended by the other team closing it", () => {
    expect(answering(match({ state: 'waiting', mine: false }), during)).toBe('started')
  })
})
