import { DAYS_MONDAY_FIRST } from '@/lib/format'
import { optionClass } from './ui'

/** A few options side by side, one of them on, or none while `value` is null. */
export function Choice<T extends string | number>({ label, value, onChange, options, disabled }: { label: string; value: T | null; onChange: (value: T) => void; options: { value: T; label: string }[]; disabled?: boolean }) {
  return (
    <div>
      <div className="mb-2 text-sm font-semibold text-soft">{label}</div>
      <div role="group" aria-label={label} className={`grid gap-2 ${options.length > 3 ? 'grid-cols-2 min-[360px]:grid-cols-none min-[360px]:auto-cols-fr min-[360px]:grid-flow-col' : 'auto-cols-fr grid-flow-col'}`}>
        {options.map((o) => (
          <button key={o.value} type="button" disabled={disabled} aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={`min-h-11 break-words rounded-xl px-1 py-1 text-sm leading-tight ${optionClass(o.value === value)}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Days of the week, as many as wanted. The last one stays on: with none, nobody could ever find them. */
export function DaysChoice({ label, value, onChange, disabled }: { label: string; value: number[]; onChange: (days: number[]) => void; disabled?: boolean }) {
  return (
    <div>
      <div className="mb-2 text-sm font-semibold text-soft">{label}</div>
      <div role="group" aria-label={label} className="grid grid-cols-7 gap-1">
        {DAYS_MONDAY_FIRST.map((name, day) => {
          const on = value.includes(day)
          return (
            <button
              key={name}
              type="button"
              disabled={disabled || (on && value.length === 1)}
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((d) => d !== day) : [...value, day].sort())}
              className={`min-h-11 rounded-lg p-0 text-sm ${optionClass(on)} ${on ? 'disabled:opacity-100' : ''}`}
            >
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
