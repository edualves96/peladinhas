import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import texts from '@/locales/pt-PT.json'
import { bestText, overText, whenText } from './text'

const words: Record<string, string> = { 'tournament.days': texts.tournament.days, 'tournament.list.tomorrow': texts.tournament.list.tomorrow, 'tournament.shirt': texts.tournament.shirt }
const t = ((key: string, values: Record<string, string>) => words[key]!.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name]!)) as unknown as TFunction

describe('when a tournament is played', () => {
  const now = new Date('2027-02-05T10:00:00Z')
  const when = (firstDay: string, lastDay = firstDay) => whenText(t, { firstDay, lastDay }, now)
  it('says the day, or the first and the last', () => {
    expect(when('2027-02-08')).toBe('Seg 8 fev')
    expect(when('2027-02-08', '2027-02-10')).toBe('8 fev a 10 fev')
    expect(when('2028-02-08', '2028-02-10')).toBe('8 fev a 10 fev 2028')
    expect(when('2027-12-30', '2028-01-02')).toBe('30 dez 2027 a 2 jan 2028')
  })
  it('says when it’s tomorrow, by the clock in Lisbon', () => {
    expect(when('2027-02-06')).toBe('Amanhã, sáb 6 fev')
    expect(when('2027-02-06', '2027-02-07')).toBe('Amanhã, 6 fev a 7 fev')
    expect(whenText(t, { firstDay: '2027-07-07', lastDay: '2027-07-07' }, new Date('2027-07-05T23:30:00Z'))).toBe('Amanhã, qua 7 jul')
  })
})

describe('the best scorers', () => {
  const teams = [{ id: 'a', name: 'Leões FC' }, { id: 'b', name: 'Águias' }]
  it('come with their team, and a shirt number says it is one', () => {
    expect(bestText(t, { teams, best: [{ team: 'a', name: 'Rui', goals: 3 }] })).toBe('Rui (Leões FC)')
    expect(bestText(t, { teams, best: [{ team: 'a', name: 'Rui', goals: 3 }, { team: 'b', name: '7', goals: 3 }] })).toBe('Rui (Leões FC) e N.º 7 (Águias)')
  })
})

describe('the days of one that is over', () => {
  const over = (firstDay: string, lastDay: string, now: string) => overText(t, { firstDay, lastDay }, new Date(now))
  it('says the year once it is another one', () => {
    expect(over('2026-12-30', '2026-12-30', '2026-12-31T12:00:00Z')).toBe('Qua 30 dez')
    expect(over('2026-12-30', '2026-12-30', '2027-01-01T12:00:00Z')).toBe('Qua 30 dez 2026')
    expect(over('2026-02-07', '2026-02-09', '2028-01-01T12:00:00Z')).toBe('7 fev a 9 fev 2026')
  })
})
