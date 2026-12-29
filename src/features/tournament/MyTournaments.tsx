import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { useMyTeams } from '@/data/queries'
import { isBeforeEnd, type TournamentSummary } from '@/data/tournaments'
import { useMyTournaments } from './hooks'
import { summaryLine } from './text'

const box = 'flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5'

/** One in a list. It opens to manage it, to write its results, or on its public page. Until that's published there's only something to open for whoever organises it. */
export function TournamentLink({ tournament }: { tournament: TournamentSummary }) {
  const { t } = useTranslation()
  const { id, code, mine, helper, name } = tournament
  const content = (
    <span className="min-w-0 flex-1">
      <span className="block break-words text-[15px] font-semibold">{name}</span>
      <span className="mt-0.5 block text-xs text-muted">{summaryLine(t, tournament)}</span>
    </span>
  )
  const chevron = <IconChevron className="shrink-0 text-muted" />
  if (mine || (helper && code))
    return (
      <Link to="/torneios/$id" params={{ id }} className={`${box} hover:border-muted`}>
        {content}
        {chevron}
      </Link>
    )
  return code ? (
    <Link to="/torneio/$code" params={{ code }} className={`${box} hover:border-muted`}>
      {content}
      {chevron}
    </Link>
  ) : (
    <div className={box}>{content}</div>
  )
}

const isOver = ({ state }: TournamentSummary) => ['finished', 'ended', 'cancelled', 'stopped'].includes(state)

/** On Início: the tournaments still to come or being played. Without any, it says nothing: the way to create one is in the menu. */
export function MyTournaments() {
  const { t } = useTranslation()
  const current = (useMyTournaments().data ?? []).filter((x) => !isOver(x))
  const runsTeam = useMyTeams().data?.some((team) => team.role.isStaff)
  if (current.length === 0) return null
  // Accepted before having a team here, perhaps: the games can now be in it.
  const canLink = runsTeam && current.some((x) => isBeforeEnd(x.state) && x.entries?.some((entry) => !entry.team && !entry.left))
  return (
    <section aria-labelledby="torneios" className="flex flex-col gap-2">
      <SectionLabel id="torneios" className="mt-1">
        {t('tournament.title')}
      </SectionLabel>
      {current.map((x) => (
        <TournamentLink key={x.id} tournament={x} />
      ))}
      {canLink && (
        <Link to="/torneios" className="flex min-h-9 items-center gap-1 self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
          {t('tournament.entry.hint')}
          <IconChevron />
        </Link>
      )}
    </section>
  )
}

/** On Início before having a team: nobody needs one for this. */
export function TournamentsLink() {
  const { t } = useTranslation()
  return (
    <Link to="/torneios" className={`${box} hover:border-muted`}>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{t('tournament.title')}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted">{t('tournament.linkText')}</span>
      </span>
      <IconChevron className="shrink-0 text-muted" />
    </Link>
  )
}
