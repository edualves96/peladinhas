import { describe, expect, it } from 'vitest'
import { dollars, findTeams, niceTop, type ManagedTeam } from './managers'
import type { TeamPlanVM } from './plan'

const now = new Date('2027-02-16T12:00:00Z')
const team = (name: string, plan: Partial<TeamPlanVM> = {}, change: Partial<ManagedTeam> = {}): ManagedTeam => ({
  plan: {
    team: { id: name, name }, isAdmin: false, on: true, free: false, online: false, launchDay: null, onTrial: false, lastDay: '2027-03-16',
    packs: 0, places: 15, members: 12, packMonths: 1, packsAhead: 0, payments: null, request: null, ...plan,
  },
  city: 'Évora', createdAt: '2027-01-01T10:00:00Z', admin: { name: 'João Conceição', email: 'joao@5aside.test' }, request: null, ...change,
})
const request = { id: 'r', months: 1, packs: 0, cents: 1000, askedAt: '2027-02-16T10:00:00Z' }
const teams = [
  team('Leões da Rua'),
  team('Trial FC', { onTrial: true }, { city: 'Porto', request }),
  team('Acabou', { lastDay: '2027-02-15' }),
  team('Parada', { lastDay: '2027-01-15' }, { request }),
  team('Amigos', { free: true, lastDay: null, packMonths: null }),
]
const names = (found: ManagedTeam[]) => found.map((t) => t.plan.team.name)

describe('findTeams', () => {
  it('finds by team, city, name or email, whatever the accents and capitals', () => {
    expect(names(findTeams(teams, 'leoes', 'all', now))).toEqual(['Leões da Rua'])
    expect(names(findTeams(teams, 'PORTO', 'all', now))).toEqual(['Trial FC'])
    expect(findTeams(teams, 'conceicao', 'all', now)).toHaveLength(5)
    expect(findTeams(teams, 'joao@5aside', 'all', now)).toHaveLength(5)
  })
  it('needs every word, in any order', () => {
    expect(names(findTeams(teams, '  rua   joao ', 'all', now))).toEqual(['Leões da Rua'])
    expect(findTeams(teams, 'rua porto', 'all', now)).toEqual([])
  })
  it('shows each kind of plan, and the ones in the 3 extra days with the paused', () => {
    expect(names(findTeams(teams, '', 'paid', now))).toEqual(['Leões da Rua'])
    expect(names(findTeams(teams, '', 'trial', now))).toEqual(['Trial FC'])
    expect(names(findTeams(teams, '', 'paused', now))).toEqual(['Acabou', 'Parada'])
    expect(names(findTeams(teams, '', 'free', now))).toEqual(['Amigos'])
  })
  it('shows who asked, whatever their plan', () => {
    expect(names(findTeams(teams, '', 'asking', now))).toEqual(['Trial FC', 'Parada'])
    expect(names(findTeams(teams, 'parada', 'asking', now))).toEqual(['Parada'])
  })
})

describe('niceTop', () => {
  it('is a round number that the highest week fits in', () => {
    expect([0, 1, 4, 5, 6, 9, 10, 11, 37, 41, 100, 101, 1234].map(niceTop)).toEqual([4, 4, 4, 5, 8, 10, 10, 20, 40, 50, 100, 200, 2000])
  })
  it('works for money in cents', () => {
    expect([1000, 3000, 12_500].map(niceTop)).toEqual([1000, 4000, 20_000])
  })
})

describe('dollars', () => {
  it('shows what a message costs, and not zero', () => {
    expect([0, 829, 1000, 15_000, 96_400, 100_000, 1_243_000, 8_000_000].map(dollars)).toEqual(['$0', '$0,0008', '$0,001', '$0,015', '$0,0964', '$0,10', '$1,24', '$8'])
  })
})
