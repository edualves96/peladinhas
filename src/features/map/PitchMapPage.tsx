import { Link, Navigate, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { PrimaryButton } from '@/components/ui'
import { canFindPlayers, type GameVM } from '@/data/games'
import type { Point } from '@/data/players'
import { useGame, usePlayersAction } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'
import { LazyMap } from './LazyMap'
import { PlaceSearch } from './PlaceSearch'
import { LISBON } from './places'

/** The captain or the admin marks the pitch on the map. Once: every game there uses it. forOpponent: they were looking for one, and go back to that. */
export function PitchMapPage({ eventId, forOpponent = false }: { eventId: string; forOpponent?: boolean }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  const online = useOnline() || IS_DEMO
  if (!detail.data) return <LoadingScreen query={detail} />
  const { game, role } = detail.data
  if (!role.isStaff) return <Navigate to="/jogo/$eventId" params={{ eventId }} replace />
  const header = (
    <PageHeader
      title={t('pitchMap.title')}
      back={
        <Link to={forOpponent ? '/jogo/$eventId/adversario' : '/jogo/$eventId'} params={{ eventId }} aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  // A copy saved before pitches could be marked doesn't say which pitch it is: wait for a fresh one.
  if (!game.venue.id) return <DetailScreen header={header}>{t(online && !detail.isError ? 'app.loading' : 'offline.needed')}</DetailScreen>
  return <Mark key={game.venue.id} game={game} venueId={game.venue.id} header={header} forOpponent={forOpponent} />
}

function Mark({ game, venueId, header, forOpponent }: { game: GameVM; venueId: string; header: ReactNode; forOpponent: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  const { venue } = game
  const [point, setPoint] = useState<Point | null>(venue.pin ?? null)
  const mark = usePlayersAction((api, at: Point) => api.markPitch(venueId, at))

  const save = () =>
    point &&
    mark.mutate([point], {
      // Usually they came here because someone is missing: straight on to the search.
      onSuccess: () => void navigate({ to: forOpponent ? '/jogo/$eventId/adversario' : canFindPlayers(game) ? '/jogo/$eventId/encontrar' : '/jogo/$eventId', params: { eventId: game.id }, replace: true }),
    })

  return (
    <DetailScreen
      header={header}
      coach={false}
      footer={
        <div className="flex flex-col gap-2">
          <ErrorNotice error={mark.error} />
          <PrimaryButton type="button" disabled={!point || !online || mark.isPending} onClick={save}>
            {t(point ? 'pitchMap.save' : 'pitchMap.tapFirst')}
          </PrimaryButton>
        </div>
      }
    >
      <div>
        <h2 className="m-0 break-words font-display text-[26px] font-bold leading-tight">{venue.name}</h2>
        <p className="m-0 mt-1 text-sm leading-snug text-soft">{t('pitchMap.intro')}</p>
      </div>
      {!IS_DEMO && (
        <PlaceSearch
          label={t('pitchMap.searchLabel')}
          placeholder={t('pitchMap.searchPlaceholder')}
          initial={venue.address || venue.name}
          near={point ?? LISBON}
          onChoose={({ lat, lon }) => setPoint({ lat, lon })}
        />
      )}
      <LazyMap point={point} center={LISBON} zoom={point ? 15 : 10} onPick={setPoint} label={t('pitchMap.mapLabel', { venue: venue.name })} />
      <p className="m-0 text-xs leading-relaxed text-muted">{t('pitchMap.note')}</p>
    </DetailScreen>
  )
}
