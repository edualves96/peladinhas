import type { TFunction } from 'i18next'
import { nextMatch, type TournamentDayMatchVM, type TournamentDayVM } from '@/data/tournamentDays'
import { groupLetter, type TournamentMatchVM, type TournamentSummary, type TournamentVM } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { dateValue, euros, shortDate, time } from '@/lib/format'

/** "Sáb 7 fev", from a day like "2027-02-07". Noon is the same day in any time zone. */
export const dayText = (day: string) => shortDate(`${day}T12:00:00Z`)

/** "7 fev", or "7 a 9 fev": the first and the last day with matches. */
export function daysText(t: TFunction, matches: TournamentMatchVM[]): string {
  const days = matches.map((m) => dateValue(m.startsAt)).sort()
  const [first, last] = [days[0], days.at(-1)]
  if (!first || !last) return ''
  return first === last ? planDay(first) : t('tournament.days', { from: planDay(first), to: planDay(last) })
}

/** "1.º" */
export const placeText = (place: number) => `${place}.º`

/** "Grupo A · Jornada 2", "Meias-finais", "3.º lugar" */
export function roundText(t: TFunction, { stage, round, group }: Pick<TournamentMatchVM, 'stage' | 'round' | 'group'>, format: TournamentVM['format']): string {
  if (stage === 'third') return t('tournament.round.third')
  if (stage === 'knockout') return knockoutText(t, round)
  const number = t('tournament.round.table', { number: round })
  return format === 'groups' && group ? `${t('tournament.group', { letter: groupLetter(group) })} · ${number}` : number
}

/** By how many teams are left. */
export const knockoutText = (t: TFunction, round: number) => t(`tournament.round.${round as 2 | 4 | 8 | 16 | 32}`)

/** The team's name, or where it will come from: "Vencedor do jogo 7", "1.º do grupo A". */
export function sideText(t: TFunction, names: ReadonlyMap<string, string>, team: string | null, from: string | null): string {
  if (team) return names.get(team) ?? '?'
  if (!from) return '?'
  if (from.startsWith('W')) return t('tournament.winnerOf', { number: from.slice(1) })
  if (from.startsWith('L')) return t('tournament.loserOf', { number: from.slice(1) })
  return t('tournament.placeOf', { place: placeText(Number(from[0])), letter: from.slice(1) })
}

/** In one of our matches: the other team, or where it will come from. */
export const opponentText = (t: TFunction, { opponent, from }: Pick<TournamentDayMatchVM, 'opponent' | 'from'>) => opponent ?? sideText(t, new Map(), null, from)

/** A day of a tournament in a few words: "Contra Leões FC", "3 jogos", or once it has started, "A seguir: 11:10, contra Leões FC". */
export function dayLine(t: TFunction, day: TournamentDayVM, started = false): string {
  const next = started ? nextMatch(day) : null
  if (next) return next.opponent ? t('tournament.day.next', { time: time(next.startsAt), opponent: next.opponent }) : t('tournament.day.nextUnknown', { time: time(next.startsAt) })
  const [first, ...others] = day.matches
  if (!first) return ''
  return others.length > 0 ? t('tournament.matchCount', { count: day.matches.length }) : first.opponent ? t('match.against', { opponent: first.opponent }) : t('match.noOpponent')
}

/** "Inscrição de €40: por pagar a quem organiza" */
export const entryText = (t: TFunction, cents: number | null, paid: boolean) =>
  cents ? t(paid ? 'tournament.entry.paid' : 'tournament.entry.unpaid', { amount: euros(cents) }) : t('tournament.entry.paidOnly')

export const namesOf = ({ teams }: Pick<TournamentVM, 'teams'>): ReadonlyMap<string, string> => new Map(teams.map((team) => [team.id, team.name]))

/** "Rui", or "N.º 7" when all that whoever wrote it knew was the shirt number. */
export const scorerText = (t: TFunction, name: string) => (/^\d+$/.test(name) ? t('tournament.shirt', { number: name }) : name)

/** "2 (4)", with the penalties. */
export const goalsText = (goals: number | null, pens: number | null) => (goals === null ? '' : pens === null ? String(goals) : `${goals} (${pens})`)

/** Under a tournament's name in a list: "Sáb 7 fev · 8 equipas · Em preparação". */
export const summaryLine = (t: TFunction, { startsOn, teams, team, mine, state }: TournamentSummary) =>
  [dayText(startsOn), mine || !team ? t('tournament.teams', { count: teams }) : team, t(`tournament.state.${state}`)].join(' · ')
