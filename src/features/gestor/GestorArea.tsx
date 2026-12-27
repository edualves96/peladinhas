import type { ManagerRole } from '@/data/managers'
import { LogPage } from './LogPage'
import { ManagedTeamPage } from './ManagedTeamPage'
import { ManagersPage } from './ManagersPage'
import { SummaryPage } from './SummaryPage'
import { TeamsPage } from './TeamsPage'

export type GestorPage = { name: 'home' | 'teams' | 'log' | 'people' } | { name: 'team'; teamId: string }

/** Every screen of the dashboard, in a file of its own that's only downloaded by who opens it. */
export default function GestorArea({ page, role }: { page: GestorPage; role: ManagerRole }) {
  switch (page.name) {
    case 'home':
      return <SummaryPage role={role} />
    case 'teams':
      return <TeamsPage role={role} />
    case 'team':
      return <ManagedTeamPage key={page.teamId} teamId={page.teamId} />
    case 'log':
      return <LogPage role={role} />
    case 'people':
      return <ManagersPage role={role} />
  }
}
