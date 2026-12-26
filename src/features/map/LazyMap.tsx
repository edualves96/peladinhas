import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { LazyPart } from '@/components/LazyPart'
import type { MapViewProps } from './MapView'

const MapView = lazy(() => import('./MapView'))

/** The map, and what to show while it's coming or when it doesn't. */
export function LazyMap(props: Omit<MapViewProps, 'onFail'>) {
  const { t } = useTranslation()
  return (
    <div className="flex h-[46dvh] min-h-[280px] flex-col overflow-hidden rounded-[14px] border border-line bg-surface">
      <LazyPart loading={t('map.loading')} failed={t('map.failed')}>
        {(onFail) => <MapView {...props} onFail={onFail} />}
      </LazyPart>
    </div>
  )
}
