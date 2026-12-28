import { describe, expect, it } from 'vitest'
import { fits, knockoutRounds, matchCount, placesFrom, teamNames, tournamentCents, tournamentInviteIn, winnerOf, type TournamentMatchVM } from './tournaments'

const match = (over: Partial<TournamentMatchVM>): TournamentMatchVM => ({
  id: 'm', number: 1, stage: 'knockout', round: 2, group: null, home: 'a', away: 'b', homeFrom: null, awayFrom: null, startsAt: '2027-02-07T10:00:00Z', pitch: 1,
  homeGoals: null, awayGoals: null, homePens: null, awayPens: null, noShow: null, version: 0, ...over,
})

describe('the price', () => {
  it('is €10 up to 10 teams, and €1 more for every 2 after that', () => {
    expect([2, 10, 11, 12, 16, 20, 24, 31, 32].map((n) => tournamentCents(n) / 100)).toEqual([10, 10, 11, 11, 13, 15, 17, 21, 21])
  })
  it('offers only the sizes that fit the teams', () => {
    expect(placesFrom(3)[0]).toBe(10)
    expect(placesFrom(13)).toEqual([14, 16, 18, 20, 22, 24, 26, 28, 30, 32])
    expect(placesFrom(32)).toEqual([32])
  })
})

describe('how many matches it takes', () => {
  const plan = { legs: 1, groupCount: 2, through: 2, thirdPlace: true }
  it('counts a league', () => {
    expect(matchCount({ ...plan, format: 'league' }, 10)).toBe(45)
    expect(matchCount({ ...plan, format: 'league', legs: 2 }, 10)).toBe(90)
  })
  it('counts a knockout, whose third place needs two semi-finals', () => {
    expect(matchCount({ ...plan, format: 'knockout' }, 8)).toBe(8)
    expect(matchCount({ ...plan, format: 'knockout', thirdPlace: false }, 8)).toBe(7)
    expect(matchCount({ ...plan, format: 'knockout' }, 3)).toBe(2)
  })
  it('counts groups of different sizes and what comes after', () => {
    expect(matchCount({ ...plan, format: 'groups' }, 10)).toBe(24)
    expect(matchCount({ ...plan, format: 'groups', groupCount: 4 }, 13)).toBe(3 + 3 + 3 + 6 + 8)
  })
  it('knows which groups can be made', () => {
    expect(fits('groups', 5, 2, 1)).toBe(false)
    expect(fits('groups', 6, 2, 2)).toBe(true)
    expect(fits('groups', 8, 2, 4)).toBe(false)
    expect(fits('league', 1, 2, 2)).toBe(false)
  })
})

it('splits what was typed into teams', () => {
  expect(teamNames(' Os  Tigres \n\nLeões FC, Águias;Dragões\n')).toEqual(['Os Tigres', 'Leões FC', 'Águias', 'Dragões'])
})

it('says who won, also on penalties', () => {
  expect(winnerOf(match({ homeGoals: 1, awayGoals: 2 }))).toBe('away')
  expect(winnerOf(match({ homeGoals: 1, awayGoals: 1, homePens: 4, awayPens: 3 }))).toBe('home')
  expect(winnerOf(match({ stage: 'table', homeGoals: 0, awayGoals: 0 }))).toBeNull()
})

it('puts the knockout in order, with the third place after the final', () => {
  const rounds = knockoutRounds([match({ id: 't', stage: 'third', number: 3 }), match({ id: 'f', number: 4 }), match({ id: 's2', round: 4, number: 2 }), match({ id: 's1', round: 4 }), match({ id: 'g', stage: 'table', round: 1 })])
  expect(rounds.map((r) => r.matches.map((m) => m.id))).toEqual([['s1', 's2'], ['f', 't']])
})

it('finds an invite in what someone pasted', () => {
  expect(tournamentInviteIn('Convite para a equipa: https://5aside.site/torneio/equipa/ABCD2345EFGH')).toBe('ABCD2345EFGH')
  expect(tournamentInviteIn('https://5aside.site/torneio/ABCD2345EFGH')).toBeNull()
})
