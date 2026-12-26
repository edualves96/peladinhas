import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { ErrorText, PrimaryButton, TextInput } from '@/components/ui'
import { roundArea, type MatchSettingsVM, type Point } from '@/data/players'
import { useMatchSettings, usePlayersAction } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'
import { LazyMap } from './LazyMap'
import { PlaceSearch } from './PlaceSearch'
import { LISBON } from './places'

/** Where someone usually is, to about 1 km, so teams nearby can find them. */
export function AreaPage() {
  const { t } = useTranslation()
  const settings = useMatchSettings()
  if (settings.data === undefined) return <LoadingScreen query={settings} />
  return (
    <ChooseArea
      saved={settings.data}
      header={
        <PageHeader
          title={t('areaMap.title')}
          back={
            <Link to="/perfil" aria-label={t('common.back')} className={backLinkClass}>
              <BackIcon />
            </Link>
          }
        />
      }
    />
  )
}

function ChooseArea({ saved, header }: { saved: MatchSettingsVM | null; header: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  const [point, setPoint] = useState<Point | null>(saved?.point ?? null)
  const [name, setName] = useState(saved?.area ?? '')
  const [missingName, setMissingName] = useState(false)
  const save = usePlayersAction((api, area: string, at: Point) => api.saveArea(area, at))
  // Rounded straight away: the exact place isn't shown, kept or sent.
  const choose = (at: Point) => setPoint(roundArea(at))
  const locate = useMutation({
    networkMode: 'always',
    mutationFn: () => new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 600_000, timeout: 15_000 })),
    onSuccess: ({ coords }) => choose({ lat: coords.latitude, lon: coords.longitude }),
  })

  function submit() {
    const short = name.trim().length < 2
    setMissingName(short)
    if (point && !short) save.mutate([name.trim(), point], { onSuccess: () => void navigate({ to: '/perfil', replace: true }) })
  }

  return (
    <DetailScreen
      header={header}
      footer={
        <div className="flex flex-col gap-2">
          <ErrorNotice error={save.error} />
          <PrimaryButton type="button" disabled={!point || !online || save.isPending} onClick={submit}>
            {t(point ? 'areaMap.save' : 'areaMap.tapFirst')}
          </PrimaryButton>
        </div>
      }
    >
      <p className="m-0 text-sm leading-snug text-soft">{t('areaMap.intro')}</p>
      {!IS_DEMO && (
        <PlaceSearch
          label={t('areaMap.searchLabel')}
          placeholder={t('areaMap.searchPlaceholder')}
          near={point ?? LISBON}
          onChoose={(place) => {
            choose(place)
            setName([place.name, place.detail].filter(Boolean).join(', ').slice(0, 60))
            setMissingName(false)
          }}
        />
      )}
      {'geolocation' in navigator && (
        <button type="button" disabled={locate.isPending} onClick={() => locate.mutate()} className="inline-flex h-9 items-center gap-1.5 self-start text-[13px] font-semibold text-accent hover:text-accent-hover disabled:opacity-50">
          <IconPin size={16} />
          {t(locate.isPending ? 'areaMap.locating' : 'areaMap.locate')}
        </button>
      )}
      {locate.isError && <ErrorText>{t('areaMap.locateFailed')}</ErrorText>}
      <LazyMap point={point} center={LISBON} zoom={point ? 12.5 : 10} area onPick={choose} label={t('areaMap.mapLabel')} />
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
        {t('areaMap.nameLabel')}
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={t('areaMap.namePlaceholder')} maxLength={60} autoComplete="off" aria-invalid={missingName} />
      </label>
      {missingName && <ErrorText>{t('areaMap.nameError')}</ErrorText>}
      <p className="m-0 text-xs leading-relaxed text-muted">{t('areaMap.privacy')}</p>
    </DetailScreen>
  )
}
