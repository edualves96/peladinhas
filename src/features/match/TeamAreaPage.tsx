import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import type { Point } from '@/data/players'
import { useMatchAction, useOpenTeam } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { ChooseArea } from '@/features/map/AreaPage'
import { useOnline } from '@/lib/useOnline'

/** Where the team usually plays, to about 1 km, so other teams nearby can find it. */
export function TeamAreaPage({ teamId }: { teamId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const settings = useOpenTeam(teamId)
  const save = useMatchAction((api, area: string, at: Point) => api.saveTeamArea(teamId, area, at))
  const header = (
    <PageHeader
      title={t('teamArea.title')}
      back={
        <Link to="/desafios/$teamId" params={{ teamId }} aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  const refused = settings.error instanceof RefusedError
  if (!settings.data && online && !refused) return <LoadingScreen query={settings} />
  if (!settings.data) {
    return (
      <DetailScreen header={header}>
        <Notice tone="warn">{t(refused ? 'openTeam.staffOnly' : 'offline.needed')}</Notice>
      </DetailScreen>
    )
  }
  return (
    <ChooseArea
      saved={settings.data}
      header={header}
      texts={{ intro: t('teamArea.intro'), map: t('teamArea.mapLabel'), name: t('teamArea.nameLabel'), privacy: t('teamArea.privacy') }}
      saving={save}
      onSave={(area, at) => save.mutate([area, at], { onSuccess: () => void navigate({ to: '/desafios/$teamId', params: { teamId }, replace: true }) })}
    />
  )
}
