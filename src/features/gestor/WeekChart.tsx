import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { niceTop, type Stats } from '@/data/managers'
import { planDay } from '@/features/plan/text'

/** One bar for each week. `values` in the same order as the weeks. */
export interface Series {
  label: string
  /** Checked against this background, also for people who confuse colours. */
  color: string
  values: number[]
}

/** "32 043" */
export const count = (n: number) => n.toLocaleString('pt-PT')

export const LIME = '#7f9d1c'
export const BLUE = '#3987e5'
export const RED = '#d0584a'

interface Weekly {
  title: string
  caption: string
  weeks: Stats['weeks']
  series: Series[]
  format?: (n: number) => string
}

const box = 'flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4'

/** A number with its weeks: the title, the total, and a small chart. */
export function WeekChart({ value, className = '', ...weekly }: Weekly & { value: string; className?: string }) {
  return (
    <section aria-label={weekly.title} className={`${box} ${className}`}>
      <Top title={weekly.title} value={value} />
      <Weeks {...weekly} />
    </section>
  )
}

const Top = ({ title, value }: { title: string; value: string }) => (
  <>
    <h3 className="m-0 text-sm font-semibold text-soft">{title}</h3>
    <p className="m-0 font-display text-xl font-bold">{value}</p>
  </>
)

/**
 * The small chart, with what it says over it. Pointing at a week, tapping it, or using the arrow keys shows that week's
 * number in place of the caption. The same numbers are in the table at the end of the page.
 */
export function Weeks({ title, caption, weeks, series, format = count }: Weekly) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const totals = weeks.map((_, i) => series.reduce((sum, s) => sum + s.values[i]!, 0))
  const highest = Math.max(0, ...totals)
  const top = niceTop(highest)
  const last = weeks.length - 1

  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    setActive(Math.min(last, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * weeks.length))))
  }
  function move(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    setActive(Math.min(last, Math.max(0, (active ?? last + (step < 0 ? 1 : 0)) + step)))
  }

  const said = (i: number) => {
    const parts = series.length === 1 ? format(totals[i]!) : series.map((s) => `${s.label} ${format(s.values[i]!)}`).join(', ')
    return i === last ? t('gestor.thisWeek', { value: parts }) : t('gestor.weekOf', { day: planDay(weeks[i]!.week), value: parts })
  }
  return (
    <>
      <p className={`m-0 mt-1 min-h-10 text-sm ${active === null ? 'text-muted' : 'font-semibold text-ink'}`}>{active === null ? caption : said(active)}</p>
      <div className="mt-1 flex flex-1 gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            tabIndex={0}
            role="img"
            aria-label={`${title}. ${said(last)}`}
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
            onKeyDown={move}
            onBlur={() => setActive(null)}
            className="relative flex min-h-16 flex-1 items-end border-b border-edge pt-px"
          >
            {highest > 0 && <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-line" />}
            {weeks.map((w, i) => (
              <div key={w.week} className={`flex flex-1 flex-col-reverse items-center self-stretch gap-0.5 ${active === i ? 'bg-surface-2' : ''}`}>
                {series.map((s, n) =>
                  s.values[i]! > 0 ? (
                    <span
                      key={s.label}
                      className={`w-3/5 max-w-6 shrink-0 ${series.slice(n + 1).every((above) => above.values[i] === 0) ? 'rounded-t-[3px]' : ''} ${active === i ? 'brightness-125' : ''}`}
                      style={{ height: `max(2px, ${(s.values[i]! / top) * 100}%)`, background: s.color }}
                    />
                  ) : null,
                )}
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted" aria-hidden="true">
            <span>{planDay(weeks[0]!.week)}</span>
            <span>{t('gestor.now')}</span>
          </div>
        </div>
        {highest > 0 && (
          <span className="-mt-2 shrink-0 text-xs text-muted" aria-hidden="true">
            {format(top)}
          </span>
        )}
      </div>
      {series.length > 1 && (
        <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-sm text-soft">
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** A number on its own, when there are no weeks to show. */
export function Figure({ title, value, caption, children }: { title: string; value: string; caption: string; children?: ReactNode }) {
  return (
    <section aria-label={title} className={box}>
      <Top title={title} value={value} />
      <p className="m-0 mt-1 text-sm text-muted">{caption}</p>
      {children}
    </section>
  )
}
