import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { checkPush, keepPushOn } from '@/lib/push'

/**
 * Keeps this device registered while someone is logged in, and listens to the service worker: an
 * alert that arrives with the app open refreshes the screen, and tapping one opens its game.
 */
export function useAlertArrivals(userId: string) {
  const queryClient = useQueryClient()
  const router = useRouter()

  useEffect(() => {
    const keep = () => void keepPushOn().catch(() => undefined) // no signal: next time
    // Someone may come back from the browser's settings having allowed or blocked them.
    const check = () => document.visibilityState === 'visible' && void checkPush()
    keep()
    window.addEventListener('online', keep)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('online', keep)
      document.removeEventListener('visibilitychange', check)
    }
  }, [userId])

  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
    const listen = (event: MessageEvent<{ type?: string; path?: string } | null>) => {
      if (event.data?.type === 'alert') {
        void queryClient.invalidateQueries({ queryKey: ['app'] })
        void queryClient.invalidateQueries({ queryKey: ['tournament'] })
      }
      if (event.data?.type === 'open' && event.data.path?.startsWith('/')) router.history.push(event.data.path)
    }
    worker?.addEventListener('message', listen)
    return () => worker?.removeEventListener('message', listen)
  }, [queryClient, router])
}
