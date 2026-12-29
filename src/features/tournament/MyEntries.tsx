import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconCheck, IconPlus } from '@/components/icons'
import { SecondaryButton } from '@/components/ui'
import { linkTeam } from '@/data/liveTournaments'
import { useMyTeams } from '@/data/queries'
import { isBeforeEnd, type MyEntryVM, type TournamentSummary } from '@/data/tournaments'
import { useOnline } from '@/lib/useOnline'
import { EntryLine } from './DayPanel'
import { useTournamentAction } from './hooks'
import { NeedsOnline } from './OwnerScreen'

/** Under a tournament that a team of mine is in: what it pays, and the 5aside team that gets the games. */
export function MyEntries({ tournament }: { tournament: TournamentSummary }) {
  const entries = (tournament.entries ?? []).filter((entry) => !entry.left)
  return entries.map((entry) => <MyEntry key={entry.id} tournament={tournament} entry={entry} alone={entries.length === 1} />)
}

function MyEntry({ tournament, entry, alone }: { tournament: TournamentSummary; entry: MyEntryVM; alone: boolean }) {
  const { t } = useTranslation()
  const online = useOnline()
  const teams = useMyTeams().data
  const link = useTournamentAction((teamId: string | null) => linkTeam(entry.id, teamId))
  const open = isBeforeEnd(tournament.state)
  // Cancelled or stopped, there are no games to show anywhere.
  const linked = ['cancelled', 'stopped'].includes(tournament.state) ? null : entry.team
  // Each one can be only one of the teams here.
  const taken = new Set(tournament.entries?.map((x) => x.team?.id))
  const run = (teams ?? []).filter((team) => team.role.isStaff)
  const mine = run.filter((team) => !taken.has(team.id))
  // Someone who only plays in a team can't put the games there. Offering a new team would leave them with two.
  const choice = linked || !open || !teams ? null : mine.length > 0 ? 'link' : teams.length === 0 ? 'create' : run.length === 0 ? 'ask' : null
  const busy = !online || link.isPending
  if (!linked && !choice && !entry.cents && !entry.paid) return null
  return (
    <section aria-label={t('tournament.entry.label', { team: entry.name })} className="-mt-1 mb-1 flex flex-col gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
      {!alone && <h3 className="m-0 break-words text-[15px] font-semibold leading-snug">{entry.name}</h3>}
      <EntryLine cents={entry.cents} paid={entry.paid} />
      {linked ? (
        <div className="flex items-center gap-2">
          <IconCheck size={16} className="shrink-0 text-accent" />
          <p className="m-0 min-w-0 flex-1 break-words text-[13px] leading-snug text-soft">{t(tournament.code || !open ? 'tournament.entry.linked' : 'tournament.entry.linkedWait', { team: linked.name })}</p>
          {open && (
            <button type="button" disabled={busy} onClick={() => window.confirm(t('tournament.entry.confirmTakeOut', { name: tournament.name })) && link.mutate(null)} className="-my-2 -mr-1 h-11 shrink-0 px-2 text-[13px] font-semibold text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50">
              {t('tournament.entry.unlink')}
            </button>
          )}
        </div>
      ) : (
        choice && (
          <>
            <p className="m-0 text-[13px] leading-snug text-soft">{t(`tournament.entry.${choice}Text`)}</p>
            {choice === 'link' && (
              <div className="flex flex-wrap gap-2">
                {mine.map((team) => (
                  <SecondaryButton key={team.id} type="button" disabled={busy} onClick={() => link.mutate(team.id)} className="max-w-full px-4 leading-tight">
                    {t('tournament.entry.linkTo', { team: team.name })}
                  </SecondaryButton>
                ))}
              </div>
            )}
            {choice === 'create' && (
              <Link to="/equipa/nova" className="flex min-h-11 items-center gap-1.5 self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
                <IconPlus size={16} />
                {t('noTeam.create')}
              </Link>
            )}
            {choice === 'link' && <NeedsOnline />}
          </>
        )
      )}
      <ErrorNotice error={link.error} />
    </section>
  )
}
