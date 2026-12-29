import { describe, expect, it } from 'vitest'
import { challengeCodeIn, currentChallenges, halfOf, placesToAsk, recentMatches, resultStep, toMatch, toOpenTeam, toTeamResults, type MyChallengeVM, type PlayedMatchVM } from './matches'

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

describe('a match without an opponent', () => {
  const read = (more: object) => toMatch({ opponent: null, linked: false, city: null, captain: null, code: 'ABCD2345', invited: null, declined: false, ...more })
  const team = (id: string, status: 'pending' | 'declined') => ({ id, name: `Equipa ${id}`, status })

  it('says who was asked', () => {
    expect(read({})).toMatchObject({ opponent: null, linked: false, asked: undefined })
    expect(read({ teams: [team('a', 'pending')] }).asked).toEqual([team('a', 'pending')])
  })

  it('can wait for up to 5 teams, and one that said no leaves its place', () => {
    expect(placesToAsk(read({}))).toBe(5)
    expect(placesToAsk(read({ teams: [team('a', 'pending'), team('b', 'declined'), team('c', 'pending')] }))).toBe(3)
    expect(placesToAsk(read({ teams: ['a', 'b', 'c', 'd', 'e'].map((id) => team(id, 'pending')) }))).toBe(0)
  })

  it('counts a team that was picked by name', () => {
    expect(placesToAsk(read({ opponent: 'Domingueiros', invited: 'd' }))).toBe(4)
  })
})

it('toOpenTeam reads the settings, with or without an area', () => {
  const row = { team: 'Quintas FC', area: null, lat: null, lon: null, level: null, adult: false, open: false, max_km: 10, days: [0, 1], phone: null, blocked: [] }
  expect(toOpenTeam(row)).toEqual({ team: 'Quintas FC', area: null, point: null, level: null, adult: false, open: false, maxKm: 10, days: [0, 1], phone: null, blocked: [] })
  expect(toOpenTeam({ ...row, area: 'Alvalade', lat: 38.75, lon: -9.15 })).toMatchObject({ area: 'Alvalade', point: { lat: 38.75, lon: -9.15 } })
})

it('halfOf gives whole cents', () => {
  expect(halfOf(5000)).toBe(2500)
  expect(halfOf(4501)).toBe(2251)
})

describe('toMatch with a result', () => {
  const result = { state: 'waiting', us: 5, them: 3, mine: true, closed: false, counts_at: '2026-12-26T22:00:00+00:00', version: 'v' }
  const read = (more: object) => toMatch({ opponent: 'Domingueiros', linked: true, city: null, captain: null, result: { ...result, ...more } }).score

  it('reads a score that waits for the other team', () => {
    expect(read({})).toEqual({ state: 'waiting', us: 5, them: 3, mine: true, closed: false, countsAt: '2026-12-26T22:00:00+00:00', version: 'v', theirScorers: [], theirs: undefined })
  })

  it("ignores what the version before this one kept on the device: the database's own shape", () => {
    const { score, ...kept } = toMatch({ opponent: 'Domingueiros', linked: true, city: null, captain: null, result })
    expect(score).toBeDefined()
    expect(kept).not.toHaveProperty('result')
  })

  it('reads both scores in a dispute, even when one is zero', () => {
    expect(read({ state: 'disputed', their_us: 0, their_them: 3 })?.theirs).toEqual({ us: 0, them: 3 })
  })
})

describe('results', () => {
  const now = Date.parse('2026-12-24T22:00:00Z')
  const match = (gameId: string, daysAgo: number, result: PlayedMatchVM['result']): PlayedMatchVM => {
    const endsAt = new Date(now - daysAgo * 86_400_000).toISOString()
    return { gameId, opponent: 'Domingueiros', startsAt: endsAt, endsAt, result }
  }
  const score = (state: 'waiting' | 'disputed' | 'final', mine = true) => ({ state, us: 5, them: 3, mine })

  it('says what the captain has to do', () => {
    expect(resultStep(null)).toBe('write')
    expect(resultStep(score('waiting', false))).toBe('confirm')
    expect(resultStep(score('waiting'))).toBeNull()
    expect(resultStep(score('disputed'))).toBe('settle')
    expect(resultStep(score('final', false))).toBeNull()
  })

  it('shows on Início what waits for the captain, and the latest score to everyone', () => {
    const matches = [match('new', 0, null), match('latest', 1, score('final')), match('dispute', 2, score('disputed')), match('forgotten', 8, null)]
    const ids = (isStaff: boolean, later = 0) => recentMatches(matches, isStaff, now + later * 86_400_000).map((m) => m.gameId)
    expect(ids(true)).toEqual(['new', 'latest', 'dispute'])
    expect(ids(false)).toEqual(['latest'])
    expect(ids(false, 2)).toEqual([])
    expect(ids(true, 6)).toEqual(['new'])
  })

  it('reads a match nobody has written about', () => {
    const row = { event_id: 'g', opponent: 'Domingueiros', starts_at: 'a', ends_at: 'b', state: null, us: null, them: null, mine: false }
    expect(toTeamResults({ record: {}, matches: [row], players: [] }).matches).toMatchObject([{ id: 'g', gameId: 'g', opponent: 'Domingueiros', startsAt: 'a', endsAt: 'b', result: null }])
  })

  it('tells apart the matches of a tournament, which share a game', () => {
    const row = (match_id: string, no_show: string | null) => ({ event_id: 'g', opponent: 'B1', starts_at: 'a', ends_at: 'b', state: 'final', us: 2, them: 2, mine: true, match_id, tournament: 'Taça', us_pens: 5, them_pens: 4, no_show })
    const { matches } = toTeamResults({ record: {}, matches: [row('m1', null), row('m2', 'them')], players: [] })
    expect(matches.map((m) => [m.id, m.gameId, m.tournament])).toEqual([['m1', 'g', 'Taça'], ['m2', 'g', 'Taça']])
    expect(matches[1]!.result).toEqual({ state: 'final', us: 2, them: 2, mine: true, usPens: 5, themPens: 4, noShow: 'them' })
    // The organiser writes them, so they never wait for the captain.
    expect(matches.map((m) => resultStep(m.result))).toEqual([null, null])
  })
})
