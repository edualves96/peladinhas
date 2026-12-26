import { createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { RootLayout } from '@/app/RootLayout'
import { BalancePage } from '@/features/game/BalancePage'
import { FindPlayerPage } from '@/features/game/FindPlayerPage'
import { EditGamePage, NewGamePage } from '@/features/game/GameFormPage'
import { GamePage } from '@/features/game/GamePage'
import { HomePage } from '@/features/home/HomePage'
import { AreaPage } from '@/features/map/AreaPage'
import { PitchMapPage } from '@/features/map/PitchMapPage'
import { PaymentPage } from '@/features/money/PaymentPage'
import { PaymentsPage } from '@/features/money/PaymentsPage'
import { RecordPaymentPage } from '@/features/money/RecordPaymentPage'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { NewPollPage } from '@/features/polls/NewPollPage'
import { PollPage } from '@/features/polls/PollPage'
import { ProfilePage } from '@/features/profile/ProfilePage'
import { CreateTeamPage } from '@/features/team/CreateTeamPage'
import { InvitePage } from '@/features/team/InvitePage'
import { TeamPage } from '@/features/team/TeamPage'
import { IS_DEMO } from '@/lib/demoMode'

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
})
const teamRoute = createRoute({ getParentRoute: () => rootRoute, path: '/equipa', component: TeamPage })
const newTeamRoute = createRoute({ getParentRoute: () => rootRoute, path: '/equipa/nova', component: CreateTeamPage })
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/convite/$code',
  component: function Invite() {
    return <InvitePage code={inviteRoute.useParams().code} />
  },
})
const profileRoute = createRoute({ getParentRoute: () => rootRoute, path: '/perfil', component: ProfilePage })
const areaRoute = createRoute({ getParentRoute: () => rootRoute, path: '/perfil/zona', component: AreaPage })
const newGameRoute = createRoute({ getParentRoute: () => rootRoute, path: '/jogo/novo', component: NewGamePage })
const gameRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/jogo/$eventId',
  component: function Game() {
    const { eventId } = gameRoute.useParams()
    return <GamePage key={eventId} eventId={eventId} />
  },
})
const editGameRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/jogo/$eventId/editar',
  component: function EditGame() {
    return <EditGamePage eventId={editGameRoute.useParams().eventId} />
  },
})
const findRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/jogo/$eventId/encontrar',
  component: function Find() {
    return <FindPlayerPage eventId={findRoute.useParams().eventId} />
  },
})
const pitchMapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/jogo/$eventId/mapa',
  component: function PitchMap() {
    return <PitchMapPage eventId={pitchMapRoute.useParams().eventId} />
  },
})
const pollRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sondagem/$pollId',
  component: function Poll() {
    const { pollId } = pollRoute.useParams()
    return <PollPage key={pollId} pollId={pollId} />
  },
})
const newPollRoute = createRoute({ getParentRoute: () => rootRoute, path: '/sondagens/nova', component: NewPollPage })
const paymentsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pagamentos', component: PaymentsPage })
const paymentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pagamentos/$paymentId',
  component: function Payment() {
    const { paymentId } = paymentRoute.useParams()
    return <PaymentPage key={paymentId} paymentId={paymentId} />
  },
})
const recordPaymentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pagamentos/registar/$eventId',
  component: function RecordPayment() {
    const { eventId } = recordPaymentRoute.useParams()
    return <RecordPaymentPage key={eventId} eventId={eventId} />
  },
})
const liveRoutes = [homeRoute, teamRoute, newTeamRoute, inviteRoute, profileRoute, areaRoute, newGameRoute, gameRoute, editGameRoute, findRoute, pitchMapRoute, pollRoute, newPollRoute, paymentsRoute, paymentRoute, recordPaymentRoute] as const

/** Alerts are real only: the demo sends none. */
const createAlertRoutes = () => [createRoute({ getParentRoute: () => rootRoute, path: '/notificacoes', component: NotificationsPage })] as const

/** The screens past M6. Only built into the demo for now; each milestone moves its screens into the real app. */
function createDemoRoutes() {
  const balanceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/jogo/$eventId/equilibrar',
    component: function Balance() {
      return <BalancePage eventId={balanceRoute.useParams().eventId} />
    },
  })
  return [balanceRoute] as const
}

// IS_DEMO is fixed at build time, so the real build leaves the demo screens out entirely.
const routeTree = rootRoute.addChildren(IS_DEMO ? [...liveRoutes, ...createDemoRoutes()] : [...liveRoutes, ...createAlertRoutes()])

// BASE_URL is '/' normally, '/peladinhas/' in the demo build on GitHub Pages.
export const router = createRouter({
  routeTree,
  basepath: import.meta.env.BASE_URL.replace(/\/+$/, '') || '/',
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

function NotFound() {
  const { t } = useTranslation()
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="font-display text-3xl font-bold">{t('notFound.title')}</h1>
      <Link to="/" className="font-semibold text-accent hover:text-accent-hover">
        {t('notFound.back')}
      </Link>
    </main>
  )
}
