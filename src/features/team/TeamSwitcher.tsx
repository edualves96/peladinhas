import { useTranslation } from 'react-i18next'
import { useMyTeams, useSwitchTeam } from '@/data/queries'

/** The team's name in the header. With more than one team, it's a menu to change between them. */
export function TeamSwitcher({ currentId, name, onlyIfSeveral = false }: { currentId: string; name: string; onlyIfSeveral?: boolean }) {
  const { t } = useTranslation()
  const teams = useMyTeams()
  const switchTeam = useSwitchTeam()

  if ((!teams.data || teams.data.length < 2) && onlyIfSeveral) return null
  if (!teams.data || teams.data.length < 2) return <span className="min-w-0 truncate text-sm font-semibold text-soft">{name}</span>
  return (
    <select aria-label={t('team.switch')} value={currentId} onChange={(e) => switchTeam(e.target.value)} className="h-11 min-w-0 max-w-[200px] cursor-pointer truncate rounded-xl border border-edge bg-bg px-3 text-sm font-semibold text-ink [color-scheme:dark] hover:bg-surface-2">
      {teams.data.map((team) => (
        <option key={team.id} value={team.id} className="bg-surface">
          {team.name}
        </option>
      ))}
    </select>
  )
}
