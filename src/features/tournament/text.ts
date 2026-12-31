import type { TFunction } from 'i18next'
import { nextMatch, type TournamentDayMatchVM, type TournamentDayVM } from '@/data/tournamentDays'
import { groupLetter, type ListedTournamentVM, type matchClock, type MatchesFrom, type MatchTimes, type TournamentMatchVM, type TournamentSummary, type TournamentVM } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { dateValue, euros, shortDate, time } from '@/lib/format'

/** "Sáb 7 fev", from a day like "2027-02-07". Noon is the same day in any time zone. */
export const dayText = (day: string) => shortDate(`${day}T12:00:00Z`)

/** "7 fev", or "7 a 9 fev": the first and the last day with matches. */
export function daysText(t: TFunction, matches: TournamentMatchVM[]): string {
  const days = matches.map((m) => dateValue(m.startsAt)).sort()
  const [first, last] = [days[0], days.at(-1)]
  if (!first || !last) return ''
  return first === last ? planDay(first) : spanText(t, first, last)
}

/** "7 fev a 9 fev", or "7 fev a 9 fev 2028": the year only once, unless it changes in between. */
const spanText = (t: TFunction, first: string, last: string, now?: Date) => t('tournament.days', { from: planDay(first, new Date(`${last}T12:00:00Z`)), to: planDay(last, now) })

/** When one in everyone's list is played: "Sáb 7 fev", "7 fev a 9 fev", or "Amanhã, sáb 7 fev". */
export function whenText(t: TFunction, { firstDay, lastDay }: Pick<ListedTournamentVM, 'firstDay' | 'lastDay'>, now = new Date()): string {
  const days = firstDay === lastDay ? dayText(firstDay) : spanText(t, firstDay, lastDay, now)
  return dateValue(new Date(now.getTime() + 86_400_000)) === firstDay ? t('tournament.list.tomorrow', { days: days.toLowerCase() }) : days
}

/** The same for one that's over and may stay in the list for years: "Sáb 7 fev 2026", once that isn't this year. More than one day already says it. */
export function overText(t: TFunction, days: Pick<ListedTournamentVM, 'firstDay' | 'lastDay'>, now = new Date()): string {
  const year = days.lastDay.slice(0, 4)
  return days.firstDay === days.lastDay && year !== dateValue(now).slice(0, 4) ? `${dayText(days.lastDay)} ${year}` : whenText(t, days, now)
}

/** "Rui (Leões FC)", or "Rui (Leões FC) e Zé (Águias)". */
export const bestText = (t: TFunction, { best, teams }: Pick<ListedTournamentVM, 'best' | 'teams'>) =>
  new Intl.ListFormat('pt').format((best ?? []).map(({ name, team }) => `${scorerText(t, name)} (${namesOf({ teams }).get(team) ?? '?'})`))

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

/** A day of a tournament in a few words: "Contra Leões FC", "3 jogos", or once it has started, "A jogar, contra Leões FC" or "A seguir: 11:10, contra Leões FC". */
export function dayLine(t: TFunction, day: TournamentDayVM, started = false): string {
  const now = day.matches.find((m) => m.playing && m.opponent)
  if (now) return t('tournament.day.now', { opponent: now.opponent })
  const next = started ? nextMatch(day) : null
  if (next) return next.opponent ? t('tournament.day.next', { time: time(next.startsAt), opponent: next.opponent }) : t('tournament.day.nextUnknown', { time: time(next.startsAt) })
  const [first, ...others] = day.matches
  if (!first) return ''
  return others.length > 0 ? t('tournament.matchCount', { count: day.matches.length }) : first.opponent ? t('match.against', { opponent: first.opponent }) : t('match.noOpponent')
}

/** "Inscrição de €40: por pagar a quem organiza" */
export const entryText = (t: TFunction, cents: number | null, paid: boolean) =>
  cents ? t(paid ? 'tournament.entry.paid' : 'tournament.entry.unpaid', { amount: euros(cents) }) : t('tournament.entry.paidOnly')

export const namesOf = ({ teams }: Pick<MatchesFrom, 'teams'>): ReadonlyMap<string, string> => new Map(teams.map((team) => [team.id, team.name]))

/** "Rui", or "N.º 7" when all that whoever wrote it knew was the shirt number. */
export const scorerText = (t: TFunction, name: string) => (/^\d+$/.test(name) ? t('tournament.shirt', { number: name }) : name)

/** "2 (4)", with the penalties. */
export const goalsText = (goals: number | null, pens: number | null) => (goals === null ? '' : pens === null ? String(goals) : `${goals} (${pens})`)

/** "12,5" */
const decimal = (n: number) => String(n).replace('.', ',')

/** "2 partes de 15 min, com 5 min de intervalo", or "30 min seguidos" */
export function shapeText(t: TFunction, { matchMinutes = 0, parts = 1, breakMinutes = 0 }: MatchTimes): string {
  if (parts === 1) return t('tournament.play.whole', { minutes: matchMinutes })
  return t(breakMinutes > 0 ? 'tournament.play.halvesBreak' : 'tournament.play.halves', { part: decimal(matchMinutes / 2), rest: breakMinutes })
}

/** "07:05" */
export const clockText = (seconds: number) => [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((n) => String(n).padStart(2, '0')).join(':')

/** "12'", "15+" once a part should have ended, or "Int." for the break. */
export const minuteText = (t: TFunction, { step, seconds, end, late }: ReturnType<typeof matchClock>) =>
  step === 'break' ? t('tournament.play.breakShort') : late === null ? `${Math.floor(seconds / 60) + 1}'` : `${Math.ceil(end / 60)}+`

/** Under a tournament's name in a list: "Sáb 7 fev · 8 equipas · Em preparação". */
export const summaryLine = (t: TFunction, { startsOn, teams, team, mine, state }: TournamentSummary) =>
  [dayText(startsOn), mine || !team ? t('tournament.teams', { count: teams }) : team, t(`tournament.state.${state}`)].join(' · ')
