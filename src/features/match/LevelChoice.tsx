import { useTranslation } from 'react-i18next'
import { Choice } from '@/components/Choice'
import { LEVELS, type Level } from '@/data/matches'

/** How seriously the team plays. Only shown to the others: it doesn't decide who finds whom. */
export function LevelChoice({ value, onChange }: { value: Level | null; onChange: (level: Level) => void }) {
  const { t } = useTranslation()
  return (
    <div>
      <Choice<Level | ''> label={t('openTeam.levelLabel')} value={value ?? ''} onChange={(level) => level && onChange(level)} options={LEVELS.map((level) => ({ value: level, label: t(`openTeam.level.${level}`) }))} />
      {value && <p className="m-0 mt-1.5 text-[13px] leading-snug text-muted">{t(`openTeam.levelNote.${value}`)}</p>}
    </div>
  )
}
