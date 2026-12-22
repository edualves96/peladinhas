import { createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/app/profileContext'
import { RootLayout } from '@/app/RootLayout'
import { BalancePage } from '@/features/game/BalancePage'
import { FindPlayerPage } from '@/features/game/FindPlayerPage'
import { GamePage } from '@/features/game/GamePage'
import { HomePage } from '@/features/home/HomePage'
import { TeamHomePage } from '@/features/home/TeamHomePage'
import { MoneyPage } from '@/features/money/MoneyPage'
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
  component: function Home() {
    const profile = useCurrentProfile()
    // The screens past M0 only exist in the demo build so far; each milestone brings its own to the real app.
    return IS_DEMO ? <TeamHomePage /> : <HomePage profile={profile} />
  },
})

/** The screens past M0. Only built into the demo for now; each milestone moves its screens into the real app. */
function createDemoRoutes() {
  const teamRoute = createRoute({ getParentRoute: () => rootRoute, path: '/equipa', component: TeamPage })
  const moneyRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pagamentos', component: MoneyPage })
  const profileRoute = createRoute({ getParentRoute: () => rootRoute, path: '/perfil', component: ProfilePage })
  const gameRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/jogo/$eventId',
    component: function Game() {
      return <GamePage eventId={gameRoute.useParams().eventId} />
    },
  })
  const findRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/jogo/$eventId/encontrar',
    component: function Find() {
      return <FindPlayerPage eventId={findRoute.useParams().eventId} />
    },
  })
  const balanceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/jogo/$eventId/equilibrar',
    component: function Balance() {
      return <BalancePage eventId={balanceRoute.useParams().eventId} />
    },
  })
  const pollRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/sondagem/$pollId',
    component: function Poll() {
      return <PollPage pollId={pollRoute.useParams().pollId} />
    },
  })
  const newPollRoute = createRoute({ getParentRoute: () => rootRoute, path: '/sondagens/nova', component: NewPollPage })
  const newTeamRoute = createRoute({ getParentRoute: () => rootRoute, path: '/equipa/nova', component: CreateTeamPage })
  const inviteRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/convite/$code',
    component: function Invite() {
      return <InvitePage code={inviteRoute.useParams().code} />
    },
  })
  return [teamRoute, newTeamRoute, inviteRoute, moneyRoute, profileRoute, gameRoute, findRoute, balanceRoute, pollRoute, newPollRoute] as const
}

// IS_DEMO is fixed at build time, so the real build leaves the demo screens out entirely.
const routeTree = rootRoute.addChildren(IS_DEMO ? [homeRoute, ...createDemoRoutes()] : [homeRoute])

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
