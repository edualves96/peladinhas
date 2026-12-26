import { describe, expect, it } from 'vitest'
import { balanceSides, seedOf, shuffleSides, type BalancePlayer } from './balance'
import type { GameVM } from './games'
import { confirmedSides, levelOf, moved, peopleGoing, rate, sidesNow, withSides, type Sides } from './sides'

const ten: BalancePlayer[] = [9, 8, 8, 7, 7, 6, 6, 5, 5, 4].map((score, i) => ({ id: `p${i}`, score, isGoalkeeper: i === 3 || i === 8 }))
const seeds = Array.from({ length: 40 }, (_, seed) => seed)

const on = (players: BalancePlayer[], sides: Sides, side: string) => players.filter((p) => sides[p.id] === side)
const average = (players: BalancePlayer[]) => players.reduce((sum, p) => sum + p.score, 0) / players.length
const gap = (players: BalancePlayer[], sides: Sides) => Math.abs(average(on(players, sides, 'bibs')) - average(on(players, sides, 'no_bibs')))

describe('balanceSides', () => {
  it('makes two even sides with a goalkeeper each, whatever the seed', () => {
    for (const seed of seeds) {
      const sides = balanceSides(ten, seed)
      expect(on(ten, sides, 'bibs')).toHaveLength(5)
      expect(on(ten, sides, 'no_bibs')).toHaveLength(5)
      expect(on(ten, sides, 'bibs').filter((p) => p.isGoalkeeper)).toHaveLength(1)
      expect(gap(ten, sides)).toBeLessThanOrEqual(0.2)
    }
  })

  it('with an odd number, one side has one more, and the average is what counts', () => {
    const eleven = [...ten, { id: 'p10', score: 6.4, isGoalkeeper: false }]
    for (const seed of seeds) {
      const sides = balanceSides(eleven, seed)
      expect([on(eleven, sides, 'bibs').length, on(eleven, sides, 'no_bibs').length].sort()).toEqual([5, 6])
      expect(gap(eleven, sides)).toBeLessThan(0.5)
    }
  })

  it("doesn't always give the bibs to the best player", () => {
    const best = seeds.map((seed) => balanceSides(ten, seed).p0)
    expect(new Set(best).size).toBe(2)
    expect(new Set(['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8'].map((id) => balanceSides(ten, seedOf(id)).p0)).size).toBe(2)
  })

  it('copes with hardly anyone', () => {
    expect(balanceSides([], 0)).toEqual({})
    expect(Object.values(balanceSides(ten.slice(0, 2), 0)).sort()).toEqual(['bibs', 'no_bibs'])
  })
})

describe('shuffleSides', () => {
  const together = (sides: Sides) => ten.filter((p) => sides[p.id] === sides.p0).map((p) => p.id).join()

  it('gives another fair split each time, not the same one with the bibs swapped', () => {
    let current = { sides: balanceSides(ten, 0), seed: 0 }
    for (let i = 0; i < 10; i++) {
      const next = shuffleSides(ten, current.seed, current.sides)
      expect(together(next.sides)).not.toBe(together(current.sides))
      expect(gap(ten, next.sides)).toBeLessThanOrEqual(0.2)
      current = next
    }
  })

  it('stops when there is no other', () => {
    const two = ten.slice(0, 2)
    expect(Object.keys(shuffleSides(two, 0, balanceSides(two, 0)).sides)).toHaveLength(2)
  })
})

const player = (id: string, name: string, status: string | null, extra = {}) => ({ id, name, status, position: null, isMe: false, isCaptain: false, ...extra })
const game = {
  players: [player('c', 'Carla', 'going', { isMe: true }), player('a', 'Ana', 'going', { isCaptain: true, position: 'gk' }), player('d', 'Diogo', 'not_going'), player('e', 'Eva', 'going')],
  guests: [{ id: 'g1', name: 'Tó', playerId: null }, { id: 'g2', name: 'Nuno', playerId: 'n' }],
  invites: [{ id: 'n', name: 'Nuno', position: 'gk', status: 'accepted' }],
  sides: [
    { id: 'c', guestName: null, side: 'bibs' },
    { id: 'a', guestName: null, side: 'no_bibs' },
    { id: 'd', guestName: null, side: 'bibs' },
    { id: 'n', guestName: null, side: 'bibs' },
    { id: null, guestName: 'Rui', side: 'no_bibs' },
  ],
} as unknown as GameVM

describe('sidesNow', () => {
  it('shows who is on each side by name, who has none, and who dropped out', () => {
    const now = sidesNow(game)!
    expect(now.bibs.map((p) => p.name)).toEqual(['Carla', 'Nuno'])
    expect(now.no_bibs.map((p) => p.name)).toEqual(['Ana'])
    expect(now.none.map((p) => p.name)).toEqual(['Eva', 'Tó'])
    expect(now.gone).toEqual(['Diogo', 'Rui'])
    expect(now.mine).toBe('bibs')
  })

  it('knows a found player by their own id and position', () => {
    expect(peopleGoing(game).find((p) => p.name === 'Nuno')).toMatchObject({ id: 'n', position: 'gk', isGuest: true })
  })

  it('is empty before the captain confirms, also in a copy saved before this existed', () => {
    expect(sidesNow({ ...game, sides: [] })).toBeNull()
    expect(sidesNow({ ...game, sides: undefined })).toBeNull()
    expect(confirmedSides({ ...game, sides: undefined })).toBeNull()
  })
})

describe('making them by hand', () => {
  const people = rate(peopleGoing(game), { a: 8, c: 4 })

  it('counts whoever has no score as the average of the team', () => {
    expect(people.map((p) => [p.name, p.rating, p.score])).toEqual([['Ana', 8, 8], ['Carla', 4, 4], ['Eva', null, 6], ['Nuno', null, 6], ['Tó', null, 6]])
    expect(rate(peopleGoing(game), {}).every((p) => p.rating === null && p.score === 5.5)).toBe(true)
  })

  it('moves someone to the other side, or to the one with fewer people', () => {
    const sides: Sides = { a: 'bibs', c: 'bibs', n: 'no_bibs' }
    expect(moved(people, sides, 'a')).toEqual({ ...sides, a: 'no_bibs' })
    expect(moved(people, sides, 'e')).toEqual({ ...sides, e: 'no_bibs' })
    expect(sides.a).toBe('bibs')
  })

  it('shows what was just confirmed as if it had been read again', () => {
    const after = withSides(game, { a: 'bibs', c: 'no_bibs', n: 'bibs', g1: 'no_bibs', d: 'bibs' })
    expect(after.sides).toEqual([
      { id: 'a', guestName: null, side: 'bibs' },
      { id: 'n', guestName: null, side: 'bibs' },
      { id: 'c', guestName: null, side: 'no_bibs' },
      { id: 'g1', guestName: 'Tó', side: 'no_bibs' },
    ])
    expect(sidesNow(after)).toMatchObject({ gone: [], none: [{ name: 'Eva' }] })
  })

  it('gives each side its level', () => {
    expect(levelOf(people, { a: 'bibs', e: 'bibs', c: 'no_bibs' }, 'bibs')).toBe(7)
    expect(levelOf(people, { a: 'bibs' }, 'no_bibs')).toBe(0)
  })
})
