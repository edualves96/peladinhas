import { Component, lazy, Suspense, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '@/components/ui'
import { useOnline } from '@/lib/useOnline'
import type { MapViewProps } from './MapView'

const MapView = lazy(() => import('./MapView'))

/** The map, and what to show while it's coming or when it doesn't. */
export function LazyMap(props: Omit<MapViewProps, 'onFail'>) {
  const { t } = useTranslation()
  const online = useOnline()
  const [failed, setFailed] = useState(false)
  const message = (text: string, retry?: boolean) => (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-soft" role="status">
      {text}
      {retry && (
        <SecondaryButton type="button" onClick={() => void reload()} className="!w-auto">
          {t('profile.retry')}
        </SecondaryButton>
      )}
    </div>
  )
  return (
    <div className="h-[46dvh] min-h-[280px] overflow-hidden rounded-[14px] border border-line bg-surface">
      {failed ? (
        message(online ? t('map.failed') : t('offline.needed'), online)
      ) : (
        <Catch onFail={() => setFailed(true)}>
          <Suspense fallback={message(t('map.loading'))}>
            <MapView {...props} onFail={() => setFailed(true)} />
          </Suspense>
        </Catch>
      )}
    </div>
  )
}

/** The map's code isn't kept on the device. If it's gone from the server, there's a newer version of the app: get it first. */
async function reload() {
  await navigator.serviceWorker
    ?.getRegistration()
    .then((registration) => registration?.update())
    .catch(() => undefined)
  window.location.reload()
}

/** Also for browsers that can't draw it. */
class Catch extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override componentDidCatch() {
    this.props.onFail()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}
