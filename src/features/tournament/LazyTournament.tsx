import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen } from '@/components/bits'
import { LazyPart } from '@/components/LazyPart'
import type { TournamentScreen } from './TournamentArea'

// Marked as pure so that the demo, which has no tournaments, leaves them out of its files.
const TournamentArea = /* @__PURE__ */ lazy(() => import('./TournamentArea'))

/** The way into any tournament screen. */
export function LazyTournament({ screen }: { screen: TournamentScreen }) {
  const { t } = useTranslation()
  return (
    // Around the two public pages there's nothing of the app, not even while they load.
    <LazyPart loading={screen.name === 'public' || screen.name === 'invite' ? t('app.loading') : <LoadingScreen tab={screen.name === 'list'} />} failed={t('app.loadError')}>
      {() => <TournamentArea screen={screen} />}
    </LazyPart>
  )
}
