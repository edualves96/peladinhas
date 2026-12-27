import { describe, expect, it } from 'vitest'
import { toMatch } from './liveMatches'
import { challengeCodeIn, currentChallenges, halfOf, type MyChallengeVM } from './matches'

describe('challengeCodeIn', () => {
  it('finds the code in a link, however it was pasted', () => {
    expect(challengeCodeIn('https://5aside.site/desafio/ABCD2345')).toBe('ABCD2345')
    expect(challengeCodeIn('  5aside.site/desafio/abcd2345/ ')).toBe('ABCD2345')
    expect(challengeCodeIn('A equipa Quintas FC desafia-vos para um jogo. Aceitem aqui: https://5aside.site/desafio/ABCD2345?fbclid=x')).toBe('ABCD2345')
  })

  it('leaves invites and codes alone', () => {
    expect(challengeCodeIn('https://5aside.site/convite/ABCD2345')).toBeNull()
    expect(challengeCodeIn('ABCD2345')).toBeNull()
    expect(challengeCodeIn('')).toBeNull()
  })
})

describe('currentChallenges', () => {
  it('drops the ones that have already started', () => {
    const at = (startsAt: string): MyChallengeVM => ({ code: startsAt, teamId: 't', team: 'Quintas FC', opponent: 'Domingueiros', startsAt, venue: 'Campo' })
    const list = [at('2026-12-30T21:00:00Z'), at('2026-12-31T21:00:00Z')]
    expect(currentChallenges(list, Date.parse('2026-12-30T21:00:00Z')).map((c) => c.code)).toEqual(['2026-12-31T21:00:00Z'])
  })
})

describe('toMatch', () => {
  it('reads what the database says about the other team', () => {
    expect(toMatch({ opponent: 'Domingueiros', linked: true, city: 'Porto', captain: 'Fábio', going: 4 })).toMatchObject({ opponent: 'Domingueiros', linked: true, city: 'Porto', captain: 'Fábio', going: 4, change: undefined })
  })

  it('reads the change that is being asked, when there is one', () => {
    const change = { id: 'c', mine: false, starts_at: '2026-12-31T21:00:00+00:00', ends_at: '2026-12-31T22:00:00+00:00', venue: null, address: null }
    expect(toMatch({ opponent: 'Domingueiros', linked: true, city: null, captain: null, change }).change).toEqual({
      id: 'c',
      mine: false,
      startsAt: '2026-12-31T21:00:00+00:00',
      endsAt: '2026-12-31T22:00:00+00:00',
      venue: null,
      address: null,
    })
  })
})

it('halfOf gives whole cents', () => {
  expect(halfOf(5000)).toBe(2500)
  expect(halfOf(4501)).toBe(2251)
})
