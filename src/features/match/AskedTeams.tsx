import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import type { AskedTeamVM } from '@/data/matches'
import { useMatchAction } from '@/data/queries'
import { useOnline } from '@/lib/useOnline'

/** The teams a match was offered to, and what each one said. The ones still thinking can be taken back. */
export function AskedTeams({ gameId, teams }: { gameId: string; teams: AskedTeamVM[] }) {
  const { t } = useTranslation()
  const online = useOnline()
  const takeBack = useMatchAction((api, teamId: string) => api.takeBack(gameId, teamId))
  if (teams.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <ul aria-label={t('match.asked')} className="m-0 flex list-none flex-col gap-1.5 p-0">
        {teams.map((team) => {
          const pending = team.status === 'pending'
          return (
            <li key={team.id} className="flex min-h-11 items-center gap-3 rounded-[10px] bg-surface-2 py-1 pl-3 pr-1">
              <span className={`min-w-0 flex-1 break-words text-sm font-semibold ${pending ? '' : 'text-muted'}`}>{team.name}</span>
              <span className={`shrink-0 text-[13px] font-semibold ${pending ? 'text-warn' : 'pr-2 text-muted'}`}>{t(`match.askedStatus.${team.status}`)}</span>
              {pending && (
                <button
                  type="button"
                  disabled={!online || takeBack.isPending}
                  onClick={() => takeBack.mutate([team.id])}
                  aria-label={t('match.takeBackFrom', { team: team.name })}
                  className="h-10 shrink-0 rounded-lg px-2.5 text-[13px] font-semibold text-soft hover:bg-line hover:text-ink disabled:opacity-50"
                >
                  {t('match.takeBack')}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <ErrorNotice error={takeBack.error} />
    </div>
  )
}
