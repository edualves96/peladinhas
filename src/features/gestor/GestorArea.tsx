import type { ManagerRole } from '@/data/managers'
import { CoachPage } from './CoachPage'
import { ExternalPage } from './ExternalPage'
import { LogPage } from './LogPage'
import { ManagedTeamPage } from './ManagedTeamPage'
import { ManagersPage } from './ManagersPage'
import { SummaryPage } from './SummaryPage'
import { TeamsPage } from './TeamsPage'
import { ManagedTournamentPage } from './ManagedTournamentPage'
import { TournamentsPage } from './TournamentsPage'

export type GestorPage = { name: 'home' | 'teams' | 'tournaments' | 'coach' | 'log' | 'people' } | { name: 'team'; teamId: string } | { name: 'tournament'; id: string } | { name: 'external'; id?: string }

/** Every screen of the dashboard, in a file of its own that's only downloaded by who opens it. */
export default function GestorArea({ page, role }: { page: GestorPage; role: ManagerRole }) {
  switch (page.name) {
    case 'home':
      return <SummaryPage role={role} />
    case 'teams':
      return <TeamsPage role={role} />
    case 'team':
      return <ManagedTeamPage key={page.teamId} teamId={page.teamId} />
    case 'tournaments':
      return <TournamentsPage role={role} />
    case 'tournament':
      return <ManagedTournamentPage key={page.id} id={page.id} />
    case 'external':
      return <ExternalPage key={page.id} id={page.id} />
    case 'coach':
      return <CoachPage role={role} />
    case 'log':
      return <LogPage role={role} />
    case 'people':
      return <ManagersPage role={role} />
  }
}
