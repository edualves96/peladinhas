import { Navigate } from '@tanstack/react-router'
import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen } from '@/components/bits'
import { LazyPart } from '@/components/LazyPart'
import { useManagerRole } from '@/data/queries'
import type { GestorPage } from './GestorArea'

// Marked as pure so that the demo, which has no way in, leaves the whole dashboard out of its files.
const GestorArea = /* @__PURE__ */ lazy(() => import('./GestorArea'))

/** The way into the dashboard. Anyone else who has the address goes to Início; the database refuses them anyway. */
export function LazyGestor({ page }: { page: GestorPage }) {
  const { t } = useTranslation()
  const role = useManagerRole()
  // This device may still remember a "no" from before they were added, so ask again before sending them away.
  if (role.data === undefined || (role.data === null && role.isFetching)) return <LoadingScreen query={role} />
  if (role.data === null) return <Navigate to="/" replace />
  return (
    <LazyPart loading={t('gestor.loading')} failed={t('gestor.failed')}>
      {() => <GestorArea page={page} role={role.data!} />}
    </LazyPart>
  )
}
