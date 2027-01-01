import { createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { RootLayout } from '@/app/RootLayout'
import { FindPlayerPage } from '@/features/game/FindPlayerPage'
import { EditGamePage, NewGamePage } from '@/features/game/GameFormPage'
import { GamePage } from '@/features/game/GamePage'
import { SidesPage } from '@/features/game/SidesPage'
import { LazyGestor } from '@/features/gestor/LazyGestor'
import { HomePage } from '@/features/home/HomePage'
import { AreaPage } from '@/features/map/AreaPage'
import { PitchMapPage } from '@/features/map/PitchMapPage'
import { ChallengePage } from '@/features/match/ChallengePage'
import { FindOpponentPage } from '@/features/match/FindOpponentPage'
import { OpenTeamPage } from '@/features/match/OpenTeamPage'
import { ResultPage } from '@/features/match/ResultPage'
import { ResultsPage } from '@/features/match/ResultsPage'
import { TeamAreaPage } from '@/features/match/TeamAreaPage'
import { PaymentPage } from '@/features/money/PaymentPage'
import { PaymentsPage } from '@/features/money/PaymentsPage'
import { RecordPaymentPage } from '@/features/money/RecordPaymentPage'
import { PricesPage } from '@/features/prices/PricesPage'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { PlanPage } from '@/features/plan/PlanPage'
import { SplitPlanPage } from '@/features/plan/SplitPlanPage'
import { NewPollPage } from '@/features/polls/NewPollPage'
import { PollPage } from '@/features/polls/PollPage'
import { ProfilePage } from '@/features/profile/ProfilePage'
import { CreateTeamPage } from '@/features/team/CreateTeamPage'
import { InvitePage } from '@/features/team/InvitePage'
import { TeamPage } from '@/features/team/TeamPage'
import { LazyTournament } from '@/features/tournament/LazyTournament'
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
const newTeamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/equipa/nova',
  // Whoever opened another team's challenge without having a team goes back to it afterwards.
  validateSearch: (search: Record<string, unknown>): { desafio?: string } => (typeof search.desafio === 'string' ? { desafio: search.desafio } : {}),
  component: function NewTeam() {
    return <CreateTeamPage challenge={newTeamRoute.useSearch().desafio} />
  },
})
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
  // Whoever came from the search for another team goes back to it afterwards.
  validateSearch: (search: Record<string, unknown>): { para?: 'adversario' } => (search.para === 'adversario' ? { para: search.para } : {}),
  component: function PitchMap() {
    return <PitchMapPage eventId={pitchMapRoute.useParams().eventId} forOpponent={pitchMapRoute.useSearch().para === 'adversario'} />
  },
})
const sidesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/jogo/$eventId/equilibrar',
  component: function MakeSides() {
    const { eventId } = sidesRoute.useParams()
    return <SidesPage key={eventId} eventId={eventId} />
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
const planRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plano/$teamId',
  // Stripe sends people back with the payment they made.
  validateSearch: (search: Record<string, unknown>): { pagamento?: string } => (typeof search.pagamento === 'string' ? { pagamento: search.pagamento } : {}),
  component: function Plan() {
    const { teamId } = planRoute.useParams()
    const { pagamento } = planRoute.useSearch()
    return <PlanPage key={`${teamId} ${pagamento}`} teamId={teamId} paymentId={pagamento} />
  },
})
const splitPlanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plano/$teamId/dividir/$paymentId',
  component: function SplitPlan() {
    const { teamId, paymentId } = splitPlanRoute.useParams()
    return <SplitPlanPage key={paymentId} teamId={teamId} paymentId={paymentId} />
  },
})
const liveRoutes = [homeRoute, teamRoute, newTeamRoute, inviteRoute, profileRoute, areaRoute, newGameRoute, gameRoute, editGameRoute, findRoute, pitchMapRoute, sidesRoute, pollRoute, newPollRoute, paymentsRoute, paymentRoute, recordPaymentRoute, planRoute, splitPlanRoute] as const

/** Alerts, matches against other teams, tournaments and the dashboard are real only: the demo sends no alerts, and has no other teams and nobody to run it. */
const createRealRoutes = () => {
  const managedTeamRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/gestor/equipas/$teamId',
    component: function ManagedTeam() {
      return <LazyGestor page={{ name: 'team', teamId: managedTeamRoute.useParams().teamId }} />
    },
  })
  const challengeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/desafio/$code',
    component: function Challenge() {
      const { code } = challengeRoute.useParams()
      return <ChallengePage key={code} code={code} />
    },
  })
  const resultRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/jogo/$eventId/resultado',
    component: function Result() {
      const { eventId } = resultRoute.useParams()
      return <ResultPage key={eventId} eventId={eventId} />
    },
  })
  const findOpponentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/jogo/$eventId/adversario',
    component: function FindOpponent() {
      const { eventId } = findOpponentRoute.useParams()
      return <FindOpponentPage key={eventId} eventId={eventId} />
    },
  })
  const openTeamRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/desafios/$teamId',
    component: function OpenTeam() {
      const { teamId } = openTeamRoute.useParams()
      return <OpenTeamPage key={teamId} teamId={teamId} />
    },
  })
  const teamAreaRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/desafios/$teamId/zona',
    component: function TeamArea() {
      const { teamId } = teamAreaRoute.useParams()
      return <TeamAreaPage key={teamId} teamId={teamId} />
    },
  })
  // The two that open without an account: see isPublic in RootLayout.
  const tournamentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/torneio/$code',
    component: () => <LazyTournament screen={{ name: 'public', code: tournamentRoute.useParams().code }} />,
  })
  const tournamentInviteRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/torneio/equipa/$code',
    component: () => <LazyTournament screen={{ name: 'invite', code: tournamentInviteRoute.useParams().code }} />,
  })
  const myTournamentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/torneios',
    // convite: whoever accepted an invite without an account comes here to keep it in one. ver: everyone's, mine, or the ones from outside.
    validateSearch: ({ convite, ver }: Record<string, unknown>): { convite?: string; ver?: 'todos' | 'meus' | 'externos' } => ({
      ...(typeof convite === 'string' && { convite }),
      // Said even when there's none, or an address with something else in it would get here as it is.
      ver: ver === 'todos' || ver === 'meus' || ver === 'externos' ? ver : undefined,
    }),
    component: function Tournaments() {
      const { convite, ver } = myTournamentsRoute.useSearch()
      return <LazyTournament screen={{ name: 'list', invite: convite, tab: ver }} />
    },
  })
  const myTournamentRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id', component: () => <LazyTournament screen={{ name: 'one', id: myTournamentRoute.useParams().id }} /> })
  const editTournamentRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/editar', component: () => <LazyTournament screen={{ name: 'edit', id: editTournamentRoute.useParams().id }} /> })
  const tournamentTeamsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/equipas', component: () => <LazyTournament screen={{ name: 'teams', id: tournamentTeamsRoute.useParams().id }} /> })
  const entriesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/inscricoes', component: () => <LazyTournament screen={{ name: 'entries', id: entriesRoute.useParams().id }} /> })
  const tournamentMatchesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/jogos', component: () => <LazyTournament screen={{ name: 'matches', id: tournamentMatchesRoute.useParams().id }} /> })
  const prizesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/premios', component: () => <LazyTournament screen={{ name: 'prizes', id: prizesRoute.useParams().id }} /> })
  const helpersRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/ajudantes', component: () => <LazyTournament screen={{ name: 'helpers', id: helpersRoute.useParams().id }} /> })
  const scorersRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/marcadores', component: () => <LazyTournament screen={{ name: 'scorers', id: scorersRoute.useParams().id }} /> })
  // What a helper's link opens. It's behind the login, because results are written with an account.
  const helpRoute = createRoute({ getParentRoute: () => rootRoute, path: '/ajudar/$code', component: () => <LazyTournament screen={{ name: 'help', code: helpRoute.useParams().code }} /> })
  const publishRoute = createRoute({ getParentRoute: () => rootRoute, path: '/torneios/$id/publicar', component: () => <LazyTournament screen={{ name: 'publish', id: publishRoute.useParams().id }} /> })
  const tournamentMatchRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/torneios/$id/jogo/$matchId',
    component: function TournamentMatch() {
      const { id, matchId } = tournamentMatchRoute.useParams()
      return <LazyTournament screen={{ name: 'match', id, matchId }} />
    },
  })
  const managedTournamentRoute = createRoute({ getParentRoute: () => rootRoute, path: '/gestor/torneios/$id', component: () => <LazyGestor page={{ name: 'tournament', id: managedTournamentRoute.useParams().id }} /> })
  const externalRoute = createRoute({ getParentRoute: () => rootRoute, path: '/gestor/externos/$id', component: () => <LazyGestor page={{ name: 'external', id: externalRoute.useParams().id }} /> })
  return [
    challengeRoute,
    tournamentRoute,
    tournamentInviteRoute,
    myTournamentsRoute,
    createRoute({ getParentRoute: () => rootRoute, path: '/torneios/novo', component: () => <LazyTournament screen={{ name: 'new' }} /> }),
    myTournamentRoute,
    editTournamentRoute,
    tournamentTeamsRoute,
    entriesRoute,
    tournamentMatchesRoute,
    prizesRoute,
    helpersRoute,
    scorersRoute,
    helpRoute,
    publishRoute,
    tournamentMatchRoute,
    managedTournamentRoute,
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor/externos/novo', component: () => <LazyGestor page={{ name: 'external' }} /> }),
    externalRoute,
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor/torneios', component: () => <LazyGestor page={{ name: 'tournaments' }} /> }),
    resultRoute,
    findOpponentRoute,
    openTeamRoute,
    teamAreaRoute,
    createRoute({ getParentRoute: () => rootRoute, path: '/equipa/resultados', component: ResultsPage }),
    createRoute({ getParentRoute: () => rootRoute, path: '/notificacoes', component: NotificationsPage }),
    // The menu's Preços. /precos is the public page, for whoever has no account.
    createRoute({ getParentRoute: () => rootRoute, path: '/plano', component: PricesPage }),
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor', component: () => <LazyGestor page={{ name: 'home' }} /> }),
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor/equipas', component: () => <LazyGestor page={{ name: 'teams' }} /> }),
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor/coach', component: () => <LazyGestor page={{ name: 'coach' }} /> }),
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor/registo', component: () => <LazyGestor page={{ name: 'log' }} /> }),
    createRoute({ getParentRoute: () => rootRoute, path: '/gestor/gestores', component: () => <LazyGestor page={{ name: 'people' }} /> }),
    managedTeamRoute,
  ] as const
}

// IS_DEMO is fixed at build time, so the demo leaves those screens out entirely.
const routeTree = rootRoute.addChildren(IS_DEMO ? [...liveRoutes] : [...liveRoutes, ...createRealRoutes()])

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
