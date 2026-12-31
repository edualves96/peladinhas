import { EditTournamentPage, NewTournamentPage } from './DetailsPages'
import { EntriesPage } from './EntriesPage'
import { HelperInvitePage, HelpersPage } from './HelpersPages'
import { TournamentMatchesPage } from './MatchesPage'
import { TournamentMatchPage } from './MatchPage'
import { TeamInvitePage, TournamentPublicPage } from './PublicPages'
import { PrizesPage, PublishPage } from './PublishPage'
import { ScorersPage } from './Scorers'
import { TournamentTeamsPage } from './TeamsPage'
import { TournamentPage } from './TournamentPage'
import { TournamentsPage, type TournamentsTab } from './TournamentsPage'

export type TournamentScreen =
  | { name: 'list'; invite?: string; tab?: TournamentsTab }
  | { name: 'new' }
  | { name: 'one' | 'edit' | 'teams' | 'entries' | 'matches' | 'prizes' | 'helpers' | 'scorers' | 'publish'; id: string }
  | { name: 'match'; id: string; matchId: string }
  | { name: 'public' | 'invite' | 'help'; code: string }

/** Every tournament screen, in a file of its own: the rest of the app opens without waiting for it. */
export default function TournamentArea({ screen }: { screen: TournamentScreen }) {
  switch (screen.name) {
    case 'list':
      return <TournamentsPage invite={screen.invite} tab={screen.tab} />
    case 'new':
      return <NewTournamentPage />
    case 'one':
      return <TournamentPage key={screen.id} id={screen.id} />
    case 'edit':
      return <EditTournamentPage key={screen.id} id={screen.id} />
    case 'teams':
      return <TournamentTeamsPage key={screen.id} id={screen.id} />
    case 'entries':
      return <EntriesPage key={screen.id} id={screen.id} />
    case 'matches':
      return <TournamentMatchesPage key={screen.id} id={screen.id} />
    case 'prizes':
      return <PrizesPage key={screen.id} id={screen.id} />
    case 'helpers':
      return <HelpersPage key={screen.id} id={screen.id} />
    case 'scorers':
      return <ScorersPage key={screen.id} id={screen.id} />
    case 'publish':
      return <PublishPage key={screen.id} id={screen.id} />
    case 'match':
      return <TournamentMatchPage key={screen.matchId} id={screen.id} matchId={screen.matchId} />
    case 'public':
      return <TournamentPublicPage key={screen.code} code={screen.code} />
    case 'invite':
      return <TeamInvitePage key={screen.code} code={screen.code} />
    case 'help':
      return <HelperInvitePage key={screen.code} code={screen.code} />
  }
}
