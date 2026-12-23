import { useTranslation } from 'react-i18next'
import { useMyTeams, useSwitchTeam } from '@/data/queries'

/** The team's name in the header. With more than one team, it's a menu to change between them. */
export function TeamSwitcher({ currentId, name, onlyIfSeveral = false }: { currentId: string; name: string; onlyIfSeveral?: boolean }) {
  const { t } = useTranslation()
  const teams = useMyTeams()
  const switchTeam = useSwitchTeam()
  const look = 'h-9 min-w-0 max-w-[190px] truncate rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink'

  if ((!teams.data || teams.data.length < 2) && onlyIfSeveral) return null
  if (!teams.data || teams.data.length < 2) return <span className={`inline-flex items-center ${look}`}>{name}</span>
  return (
    <select aria-label={t('team.switch')} value={currentId} onChange={(e) => switchTeam(e.target.value)} className={`${look} cursor-pointer hover:border-muted`}>
      {teams.data.map((team) => (
        <option key={team.id} value={team.id} className="bg-surface">
          {team.name}
        </option>
      ))}
    </select>
  )
}
