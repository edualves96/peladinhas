// Portuguese labels for dates and money, worked out from the Date itself (local time).

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const WEEKDAYS_SHORT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const toDate = (d: Date | string) => (typeof d === 'string' ? new Date(d) : d)
const pad = (n: number) => String(n).padStart(2, '0')

/** "QUI" */
export const weekdayShort = (d: Date | string) => WEEKDAYS_SHORT[toDate(d).getDay()]!
/** "DEZ" */
export const monthShort = (d: Date | string) => MONTHS[toDate(d).getMonth()]!.toUpperCase()
/** "21:00" */
export const time = (d: Date | string) => `${pad(toDate(d).getHours())}:${pad(toDate(d).getMinutes())}`
/** "Quinta, 24 dez" */
export const longDate = (d: Date | string) => {
  const x = toDate(d)
  return `${WEEKDAYS[x.getDay()]}, ${x.getDate()} ${MONTHS[x.getMonth()]}`
}
/** "Qui 24 dez" */
export const shortDate = (d: Date | string) => {
  const x = toDate(d)
  return `${WEEKDAYS[x.getDay()]!.slice(0, 3)} ${x.getDate()} ${MONTHS[x.getMonth()]}`
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "hoje", "amanhã", or "qui 24 dez". */
export function relativeDay(d: Date | string, now = new Date()): string {
  const x = toDate(d)
  const days = Math.round((startOfDay(x) - startOfDay(now)) / 86_400_000)
  if (days === 0) return 'hoje'
  if (days === 1) return 'amanhã'
  if (days === -1) return 'ontem'
  return shortDate(x).toLowerCase()
}

/** Whole days from now until d, never below 0. */
export const daysUntil = (d: Date | string, now = new Date()) =>
  Math.max(0, Math.ceil((toDate(d).getTime() - now.getTime()) / 86_400_000))

/** "€5", "€0,83", "€12,50" */
export function euros(cents: number): string {
  const whole = cents % 100 === 0
  const value = whole ? String(cents / 100) : (cents / 100).toFixed(2).replace('.', ',')
  return `€${value}`
}

/** "Tiago R." → "TR", "Jogador Demo" → "JD" */
export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : (parts[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

const WEEKDAYS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados']
/** "quintas" (as in "quintas às 21:00") */
export const weekdayPlural = (d: Date | string) => WEEKDAYS_PLURAL[toDate(d).getDay()]!

/** "todas as quintas", "todos os sábados" */
export const everyWeekday = (d: Date | string) => {
  const day = toDate(d).getDay()
  return `${day === 0 || day === 6 ? 'todos os' : 'todas as'} ${WEEKDAYS_PLURAL[day]}`
}

/** Monday-first short day names, matching available_days (0 = Monday). */
export const DAYS_MONDAY_FIRST = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
