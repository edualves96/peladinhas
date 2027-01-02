import { useTranslation } from 'react-i18next'
import { plainRowClass, RowText } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { quietLinkClass } from '@/components/ui'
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
    <div className="flex flex-col gap-2">
      <ul aria-label={t('match.asked')} className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0">
        {teams.map((team) => {
          const pending = team.status === 'pending'
          return (
            <li key={team.id} className={`${plainRowClass} px-0!`}>
              <RowText title={team.name} className={pending ? '' : 'text-muted'}>
                {t(`match.askedStatus.${team.status}`)}
              </RowText>
              {pending && (
                <button
                  type="button"
                  disabled={!online || takeBack.isPending}
                  onClick={() => takeBack.mutate([team.id])}
                  aria-label={t('match.takeBackFrom', { team: team.name })}
                  className={`${quietLinkClass} shrink-0`}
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
