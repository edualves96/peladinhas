import { describe, expect, it } from 'vitest'
import { nextMatch, toTournamentDay } from './tournamentDays'
import { entryTotals, fits, goalsIn, hasBegun, isPlaying, knockoutRounds, matchClock, matchCount, matchStep, placesFrom, teamNames, topScorers, tournamentCents, tournamentInviteIn, winnerOf, withGoal, type TournamentMatchVM } from './tournaments'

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

describe('who has paid the organiser', () => {
  const team = (id: string, left = false) => ({ id, name: id, group: null, left })
  it('counts the teams and the money', () => {
    expect(entryTotals({ teams: [team('a'), team('b'), team('c')], paid: { a: '2027-01-03' }, entryCents: 4000 })).toEqual({ teams: 3, paid: 1, cents: 12000, paidCents: 4000 })
  })
  it('leaves out a team that left without paying', () => {
    expect(entryTotals({ teams: [team('a'), team('b', true), team('c', true)], paid: { c: '2027-01-03' }, entryCents: 4000 })).toMatchObject({ teams: 2, paid: 1 })
  })
  it('works without a price, and in a copy from before there was one', () => {
    expect(entryTotals({ teams: [team('a')], paid: { a: '2027-01-03' }, entryCents: null })).toEqual({ teams: 1, paid: 1, cents: 0, paidCents: 0 })
    expect(entryTotals({ teams: [team('a')] })).toEqual({ teams: 1, paid: 0, cents: 0, paidCents: 0 })
  })
})

describe('a match being played', () => {
  const at = (clock: string) => `2027-02-07T${clock}Z`
  const now = (clock: string) => Date.parse(at(clock))
  const times = { matchMinutes: 30, parts: 2, breakMinutes: 5 }
  const first = match({ startedAt: at('10:00:00') })
  const rest = match({ startedAt: at('10:00:00'), breakAt: at('10:16:00') })
  const second = match({ startedAt: at('10:00:00'), breakAt: at('10:16:00'), secondAt: at('10:21:00') })
  it('goes from one step to the next, and a result ends it', () => {
    expect([match({}), first, rest, second, match({ homeGoals: 0, awayGoals: 0 })].map(matchStep)).toEqual(['waiting', 'first', 'break', 'second', 'over'])
  })
  it('counts each part, and the second goes on from where the first should have ended', () => {
    expect(matchClock(first, times, now('10:07:05'))).toMatchObject({ seconds: 425, late: null })
    expect(matchClock(rest, times, now('10:18:00'))).toMatchObject({ seconds: 120, end: 300, late: null })
    expect(matchClock(second, times, now('10:24:00'))).toMatchObject({ seconds: 18 * 60, end: 30 * 60, late: null })
  })
  it('stops at the end of a part, and says how late it is', () => {
    expect(matchClock(first, times, now('10:15:00'))).toMatchObject({ seconds: 900, late: 0 })
    expect(matchClock(first, times, now('15:00:00'))).toMatchObject({ seconds: 900, late: 285 * 60 })
    expect(matchClock(second, times, now('10:38:00'))).toMatchObject({ seconds: 1800, late: 120 })
  })
  it('works in one part, with an odd number of minutes, and on a phone that is a little behind', () => {
    expect(matchClock(first, { matchMinutes: 20, parts: 1 }, now('10:19:59'))).toMatchObject({ seconds: 1199, late: null })
    expect(matchClock(first, { ...times, matchMinutes: 25 }, now('10:12:30'))).toMatchObject({ seconds: 750, late: 0 })
    expect(matchClock(first, times, now('09:59:50'))).toMatchObject({ seconds: 0, late: null })
  })
  it('is only under way while the tournament is, and closes the draw as a result does', () => {
    expect([isPlaying({ state: 'live' }, first), isPlaying({ state: 'cancelled' }, first), isPlaying({ state: 'live' }, match({}))]).toEqual([true, false, false])
    expect([match({}), first, match({ homeGoals: 1, awayGoals: 0 })].map(hasBegun)).toEqual([false, true, true])
  })
})

describe('a day of a tournament in the team', () => {
  const row = (id: string, starts_at: string, over = {}) => ({ id, stage: 'table', round: 1, group: null, starts_at, pitch: 1, opponent: 'B1', from: null, us: null, them: null, us_pens: null, them_pens: null, no_show: null, ...over })
  const day = toTournamentDay({
    name: 'Taça', code: 'ABC', format: 'league', team: 'A1', entry: { id: 'e', cents: 4000, paid: false },
    matches: [row('1', '2027-02-07T10:00:00Z', { us: 2, them: 2, us_pens: 5, them_pens: 4 }), row('2', '2027-02-07T10:35:00Z', { no_show: 'them' }), row('3', '2027-02-07T11:10:00Z', { opponent: null, from: 'W7' })],
  })
  it('reads what the database says', () => {
    expect(day).toMatchObject({ name: 'Taça', entry: { id: 'e', cents: 4000, paid: false } })
    expect(day.matches[0]).toEqual({ id: '1', stage: 'table', round: 1, group: null, startsAt: '2027-02-07T10:00:00Z', pitch: 1, opponent: 'B1', from: null, us: 2, them: 2, usPens: 5, themPens: 4, noShow: null })
    expect(day.matches[1]!.noShow).toBe('them')
  })
  it('knows which match is next, even if the result of the last one is late', () => {
    const at = (time: string) => nextMatch(day, Date.parse(`2027-02-07T${time}:00Z`))?.id
    expect([at('10:05'), at('10:40'), at('11:10')]).toEqual(['2', '3', undefined])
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

describe('who scored', () => {
  const matches = [match({ number: 1, home: 'a', away: 'b' }), match({ number: 2, home: 'c', away: 'a' })]
  it('adds up each person of each team, whichever side they played on', () => {
    const scorers = [
      { match: 1, side: 'home', name: 'Rui', goals: 2 },
      { match: 1, side: 'away', name: 'Rui', goals: 1 },
      { match: 2, side: 'away', name: 'rui', goals: 1 },
      { match: 2, side: 'home', name: 'Ávila', goals: 1 },
    ] as const
    expect(topScorers({ matches, scorers: [...scorers] })).toEqual([
      { team: 'a', name: 'Rui', goals: 3, place: 1 },
      { team: 'c', name: 'Ávila', goals: 1, place: 2 },
      { team: 'b', name: 'Rui', goals: 1, place: 2 },
    ])
  })
  it('has nothing to say when the names are hidden, or the copy is from before they existed', () => {
    expect(topScorers({ matches, scorers: null })).toEqual([])
    expect(topScorers({ matches })).toEqual([])
  })
  it('gives a goal to someone already in the list, however they were written', () => {
    expect(withGoal(withGoal([{ name: 'Rui', goals: 1 }], 'RUI'), '7')).toEqual([{ name: 'Rui', goals: 2 }, { name: '7', goals: 1 }])
    expect(goalsIn([{ name: 'Rui', goals: 2 }, { name: '7', goals: 1 }])).toBe(3)
  })
})
