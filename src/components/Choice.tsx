/** A few options side by side, one of them on, or none while `value` is null. */
export function Choice<T extends string | number>({ label, value, onChange, options }: { label: string; value: T | null; onChange: (value: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-semibold text-soft">{label}</div>
      <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={`min-h-11 break-words rounded-[10px] border px-1 py-1 text-sm font-semibold leading-tight max-[359px]:text-[13px] ${o.value === value ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-ink hover:border-muted'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
