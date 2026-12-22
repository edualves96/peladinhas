import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { FOOTBALL_POSITIONS, FUTSAL_POSITIONS, type Position } from '@/lib/positions'

/** One choice out of: goalkeeper, any other position, a football position or a futsal position. */
export function PositionPicker({ value, onChange }: { value: Position | null; onChange: (position: Position) => void }) {
  const { t } = useTranslation()
  const name = useId()

  const option = (p: Position, note?: string) => (
    <label key={p} className="relative">
      <input
        type="radio"
        name={name}
        value={p}
        checked={value === p}
        onChange={() => onChange(p)}
        aria-label={t(`profile.positions.${p}`)}
        className="peer sr-only"
      />
      <span className="flex h-12 cursor-pointer flex-col items-center justify-center rounded-xl border border-line bg-surface-2 px-1 text-center text-[15px] font-semibold leading-tight text-ink hover:border-muted peer-checked:border-accent peer-checked:bg-accent peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
        {p === 'any' ? t('profile.anyPosition') : t(`profile.positions.${p}`)}
        {note && <span className="text-[11px] font-medium opacity-80">{note}</span>}
      </span>
    </label>
  )
  const heading = 'mb-1.5 mt-3 text-xs font-semibold uppercase tracking-[0.08em] text-muted'

  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 p-0 text-sm font-semibold text-soft">{t('profile.positionLabel')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {option('gk')}
        {option('any', t('profile.anyPositionNote'))}
      </div>
      <div className={heading}>{t('profile.football')}</div>
      <div className="grid grid-cols-3 gap-2">{FOOTBALL_POSITIONS.map((p) => option(p))}</div>
      <div className={heading}>{t('profile.futsal')}</div>
      <div className="grid grid-cols-3 gap-2">{FUTSAL_POSITIONS.map((p) => option(p))}</div>
    </fieldset>
  )
}
