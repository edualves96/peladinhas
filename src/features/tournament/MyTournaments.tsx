import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, plainRowClass, RowArrow, rowClass, RowText, Section } from '@/components/bits'
import { textLinkClass } from '@/components/ui'
import { useMyTeams } from '@/data/queries'
import { isBeforeEnd, type TournamentSummary } from '@/data/tournaments'
import { useMyTournaments } from './hooks'
import { summaryLine } from './text'

/** One in a list. It opens to manage it, to write its results, or on its public page. Until that's published there's only something to open for whoever organises it. */
export function TournamentLink({ tournament }: { tournament: TournamentSummary }) {
  const { t } = useTranslation()
  const { id, code, mine, helper, name } = tournament
  const text = <RowText title={name}>{summaryLine(t, tournament)}</RowText>
  if (mine || (helper && code))
    return (
      <Link to="/torneios/$id" params={{ id }} className={rowClass}>
        {text}
        <RowArrow />
      </Link>
    )
  return code ? (
    <Link to="/torneio/$code" params={{ code }} className={rowClass}>
      {text}
      <RowArrow />
    </Link>
  ) : (
    <div className={plainRowClass}>{text}</div>
  )
}

const isOver = ({ state }: TournamentSummary) => ['finished', 'ended', 'cancelled', 'stopped'].includes(state)

/** How many of them Início shows. The rest are in Torneios. */
const FEW = 3

/** On Início: the nearest tournaments still to come or being played. Without any, it says nothing: the way to create one is in the menu. */
export function MyTournaments() {
  const { t } = useTranslation()
  const current = (useMyTournaments().data ?? []).filter((x) => !isOver(x))
  const runsTeam = useMyTeams().data?.some((team) => team.role.isStaff)
  if (current.length === 0) return null
  // Accepted before having a team here, perhaps: the games can now be in it.
  const canLink = runsTeam && current.some((x) => isBeforeEnd(x.state) && x.entries?.some((entry) => !entry.team && !entry.left))
  return (
    <Section
      title={t('tournament.title')}
      action={
        current.length > FEW && (
          <Link to="/torneios" className={textLinkClass}>
            {t('tournament.list.seeAll')}
          </Link>
        )
      }
    >
      <List>
        {current.slice(0, FEW).map((x) => (
          <TournamentLink key={x.id} tournament={x} />
        ))}
      </List>
      {canLink && (
        <Link to="/torneios" className={`${textLinkClass} -my-2 self-start`}>
          {t('tournament.entry.hint')}
        </Link>
      )}
    </Section>
  )
}

/** On Início before having a team: nobody needs one for this. */
export function TournamentsLink() {
  const { t } = useTranslation()
  return (
    <List>
      <Link to="/torneios" className={rowClass}>
        <RowText title={t('tournament.title')}>{t('tournament.linkText')}</RowText>
        <RowArrow />
      </Link>
    </List>
  )
}
