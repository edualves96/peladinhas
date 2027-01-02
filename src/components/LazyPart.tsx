import { Component, Suspense, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SecondaryButton } from '@/components/ui'
import { useOnline } from '@/lib/useOnline'

/**
 * A part of the app whose code isn't kept on the device, such as the map: it's downloaded when it opens. This is
 * what shows while it's coming (words, or the shape of the screen), or when it doesn't. `children` gets a function to call if it breaks later on.
 */
export function LazyPart({ loading, failed: failedText, children }: { loading: ReactNode; failed: string; children: (onFail: () => void) => ReactNode }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [failed, setFailed] = useState(false)
  const onFail = () => setFailed(true)
  const message = (text: string, retry?: boolean) => (
    <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-soft" role="status">
      {text}
      {retry && (
        <SecondaryButton type="button" onClick={() => void reload()} className="w-auto!">
          {t('profile.retry')}
        </SecondaryButton>
      )}
    </div>
  )
  if (failed) return message(online ? failedText : t('offline.needed'), online)
  return (
    <Catch onFail={onFail}>
      <Suspense fallback={typeof loading === 'string' ? message(loading) : loading}>{children(onFail)}</Suspense>
    </Catch>
  )
}

/** If the code is gone from the server, there's a newer version of the app: get it first. */
async function reload() {
  await navigator.serviceWorker
    ?.getRegistration()
    .then((registration) => registration?.update())
    .catch(() => undefined)
  window.location.reload()
}

/** Also for browsers that can't draw a map. */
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
