import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { LazyPart } from '@/components/LazyPart'
import type { TournamentScreen } from './TournamentArea'

// Marked as pure so that the demo, which has no tournaments, leaves them out of its files.
const TournamentArea = /* @__PURE__ */ lazy(() => import('./TournamentArea'))

/** The way into any tournament screen. */
export function LazyTournament({ screen }: { screen: TournamentScreen }) {
  const { t } = useTranslation()
  return (
    <LazyPart loading={t('app.loading')} failed={t('app.loadError')}>
      {() => <TournamentArea screen={screen} />}
    </LazyPart>
  )
}
