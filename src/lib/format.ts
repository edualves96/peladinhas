import { IS_DEMO } from './demoMode'

export { euros } from './prices'

// Portuguese labels for dates and money. A game's time is always the time in Portugal, even on a
// phone set to another country. The demo makes its games up in the browser, so it uses local time.

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const WEEKDAYS_SHORT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const toDate = (d: Date | string) => (typeof d === 'string' ? new Date(d) : d)
const pad = (n: number) => String(n).padStart(2, '0')

const lisbon = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Lisbon',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
})

/** What the calendar and the clock say at that moment. Months count from 0 and weekdays from Sunday, as in Date. */
function clock(d: Date | string) {
  const x = toDate(d)
  if (IS_DEMO) return { year: x.getFullYear(), month: x.getMonth(), day: x.getDate(), weekday: x.getDay(), hours: x.getHours(), minutes: x.getMinutes() }
  const parts = Object.fromEntries(lisbon.formatToParts(x).map((p) => [p.type, Number(p.value)]))
  const [year, month, day] = [parts.year!, parts.month! - 1, parts.day!]
  return { year, month, day, weekday: new Date(Date.UTC(year, month, day)).getUTCDay(), hours: parts.hour!, minutes: parts.minute! }
}

/** "QUI" */
export const weekdayShort = (d: Date | string) => WEEKDAYS_SHORT[clock(d).weekday]!
/** 24 */
export const dayOfMonth = (d: Date | string) => clock(d).day
/** "DEZ" */
export const monthShort = (d: Date | string) => MONTHS[clock(d).month]!.toUpperCase()
export const year = (d: Date | string) => clock(d).year
/** "21:00", which is also what a time field takes. */
export const time = (d: Date | string) => {
  const x = clock(d)
  return `${pad(x.hours)}:${pad(x.minutes)}`
}
/** "2026-12-24", as a date field takes it. */
export const dateValue = (d: Date | string) => {
  const x = clock(d)
  return `${x.year}-${pad(x.month + 1)}-${pad(x.day)}`
}
/** "Quinta, 24 dez" */
export const longDate = (d: Date | string) => {
  const x = clock(d)
  return `${WEEKDAYS[x.weekday]}, ${x.day} ${MONTHS[x.month]}`
}
/** "Qui 24 dez" */
export const shortDate = (d: Date | string) => {
  const x = clock(d)
  return `${WEEKDAYS[x.weekday]!.slice(0, 3)} ${x.day} ${MONTHS[x.month]}`
}

const dayNumber = (d: Date | string) => {
  const x = clock(d)
  return Date.UTC(x.year, x.month, x.day) / 86_400_000
}

/** "hoje", "amanhã", or "qui 24 dez". */
export function relativeDay(d: Date | string, now = new Date()): string {
  const x = toDate(d)
  const days = dayNumber(x) - dayNumber(now)
  if (days === 0) return 'hoje'
  if (days === 1) return 'amanhã'
  if (days === -1) return 'ontem'
  return shortDate(x).toLowerCase()
}

/** Whole days from now until d, never below 0. */
export const daysUntil = (d: Date | string, now = new Date()) =>
  Math.max(0, Math.ceil((toDate(d).getTime() - now.getTime()) / 86_400_000))

/** The same for a price field: "50", "12,50" */
export const eurosText = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0).replace('.', ',')

/** What was typed in a price field, in cents. Null when it isn't a price. */
export function parseEuros(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/[€\s]/g, ''))
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null
}

/** "Tiago R." → "TR", "Jogador Demo" → "JD" */
export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : (parts[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

const WEEKDAYS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados']
/** "quintas" (as in "quintas às 21:00") */
export const weekdayPlural = (d: Date | string) => WEEKDAYS_PLURAL[clock(d).weekday]!

/** "todas as quintas", "todos os sábados" */
export const everyWeekday = (d: Date | string) => {
  const day = clock(d).weekday
  return `${day === 0 || day === 6 ? 'todos os' : 'todas as'} ${WEEKDAYS_PLURAL[day]}`
}

/** Monday-first short day names, matching available_days (0 = Monday). */
export const DAYS_MONDAY_FIRST = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

/** Between 23:00 and 9:00 in Portugal, when nobody gets an alert: it goes at 9:00. */
export function atNight(now: string = new Date().toISOString()): boolean {
  const { hours } = clock(now)
  return hours >= 23 || hours < 9
}
