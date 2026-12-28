import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconMore } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { addTeams, confirmTeam, removeTeam, renameTeam, renewTeamInvite, withdrawTeam } from '@/data/liveTournaments'
import { isOpenTournament, isPlayed, teamInviteLink, teamNames, type MyTournamentVM, type TournamentTeamVM } from '@/data/tournaments'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { NeedsOnline, OwnerScreen } from './OwnerScreen'
import { LinkButtons } from './parts'

/** The teams: writing them down, sending each one its invite, and what to do with one of them. */
export function TournamentTeamsPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.step.teams')}>
      {(tournament) => <Teams tournament={tournament} />}
    </OwnerScreen>
  )
}

function Teams({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const { teams, places, state } = tournament
  const started = tournament.matches.some(isPlayed)
  const open = isOpenTournament(state)
  const sorted = [...teams].sort((a, b) => Number(a.left) - Number(b.left) || a.name.localeCompare(b.name, 'pt'))
  return (
    <>
      {open && !started && teams.length < places && <AddTeams tournament={tournament} />}
      {open && !started && teams.length >= places && <Notice tone="warn">{t(places === 32 ? 'tournament.fullMost' : 'tournament.full', { places })}</Notice>}
      {open && started && <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.teamsClosed')}</p>}
      {teams.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>{t('tournament.teams', { count: teams.length })}</SectionLabel>
          {open && <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.inviteText')}</p>}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {sorted.map((team) => (
              <TeamRow key={team.id} tournament={tournament} team={team} canRemove={!started} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function AddTeams({ tournament: { id, teams, places, drawn } }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const add = useTournamentAction((names: string[]) => addTeams(id, names))
  const names = teamNames(text)

  function submit(event: FormEvent) {
    event.preventDefault()
    const long = names.find((name) => name.length < 2 || name.length > 40)
    if (names.length === 0) return setProblem(t('tournament.errorTeams'))
    if (long) return setProblem(t('tournament.errorTeamName', { name: long.slice(0, 45) }))
    if (teams.length + names.length > places) return setProblem(t('tournament.errorTooMany', { count: places - teams.length }))
    setProblem(null)
    add.mutate(names, { onSuccess: () => setText('') })
  }

  return (
    <Panel aria-labelledby="juntar">
      <SectionLabel id="juntar">{t('tournament.addTeams')}</SectionLabel>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-[13px] leading-snug text-soft">
          {t('tournament.addText')}
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setProblem(null)
            }}
            rows={Math.min(12, Math.max(3, text.split('\n').length + 1))}
            placeholder={t('tournament.addExample')}
            autoComplete="off"
            className="w-full resize-none rounded-xl border border-line bg-bg px-4 py-3 text-base text-ink outline-none placeholder:text-muted focus:border-accent"
          />
        </label>
        {drawn && <p className="m-0 text-xs leading-snug text-warn-ink">{t('tournament.addRebuilds')}</p>}
        {problem ? <ErrorText>{problem}</ErrorText> : <ErrorNotice error={add.error} />}
        <NeedsOnline />
        <PrimaryButton type="submit" disabled={add.isPending || !online}>
          {names.length > 0 ? t('tournament.add', { count: names.length }) : t('tournament.addTeams')}
        </PrimaryButton>
      </form>
    </Panel>
  )
}

const action = 'h-11 rounded-[10px] border border-line bg-surface-2 px-2 text-[13px] font-semibold leading-tight hover:border-muted disabled:opacity-50'

/** One team: whether it's in, its invite, and the rest behind the three dots. */
function TeamRow({ tournament, team, canRemove }: { tournament: MyTournamentVM; team: TournamentTeamVM; canRemove: boolean }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState<string | null>(null)
  const invite = tournament.invites[team.id]
  const act = useTournamentAction((run: () => Promise<void>) => run())
  const editable = isOpenTournament(tournament.state)
  const waiting = !team.left && !invite?.acceptedBy && !invite?.confirmed
  const status = team.left ? t('tournament.left') : invite?.acceptedBy ? t('tournament.acceptedBy', { name: invite.acceptedBy }) : t(invite?.confirmed ? 'tournament.confirmed' : 'tournament.waiting')
  const run = (what: () => Promise<void>, question?: string) => (!question || window.confirm(question)) && act.mutate(what, { onSuccess: () => setOpen(false) })

  function rename(event: FormEvent) {
    event.preventDefault()
    act.mutate(() => renameTeam(team.id, name ?? ''), {
      onSuccess: () => {
        setName(null)
        setOpen(false)
      },
    })
  }

  return (
    <li className={`flex flex-col gap-3 rounded-xl border bg-surface p-3 ${open ? 'border-muted' : 'border-line'}`}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className={`break-words text-[15px] font-semibold leading-snug ${team.left ? 'text-muted line-through' : ''}`}>{team.name}</div>
          <div className={`mt-0.5 break-words text-xs ${waiting ? 'text-warn-ink' : 'text-muted'}`}>{status}</div>
        </div>
        {editable && (
          <button type="button" aria-expanded={open} aria-label={t('tournament.options', { name: team.name })} onClick={() => setOpen(!open)} className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-soft hover:bg-surface-2 hover:text-ink">
            <IconMore />
          </button>
        )}
      </div>
      {editable && waiting && invite && <LinkButtons plain text={t('tournament.inviteShare', { team: team.name, name: tournament.name })} url={teamInviteLink(invite.code)} sendLabel={t('tournament.invite')} />}
      {open && name === null && (
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className={action} disabled={!online || act.isPending} onClick={() => setName(team.name)}>
            {t('tournament.rename')}
          </button>
          {!team.left && !invite?.acceptedBy && (
            <button type="button" className={action} disabled={!online || act.isPending} onClick={() => run(() => confirmTeam(team.id, !invite?.confirmed))}>
              {t(invite?.confirmed ? 'tournament.unconfirm' : 'tournament.confirm')}
            </button>
          )}
          {!team.left && (
            <button type="button" className={action} disabled={!online || act.isPending} onClick={() => run(() => renewTeamInvite(team.id), t(invite?.acceptedBy ? 'tournament.renewConfirmAccepted' : 'tournament.renewConfirm', { name: invite?.acceptedBy, team: team.name }))}>
              {t('tournament.renew')}
            </button>
          )}
          {canRemove ? (
            <button type="button" className={`${action} text-danger`} disabled={!online || act.isPending} onClick={() => run(() => removeTeam(team.id), t(tournament.drawn ? 'tournament.removeConfirmDrawn' : 'tournament.removeConfirm', { team: team.name }))}>
              {t('tournament.remove')}
            </button>
          ) : (
            <button type="button" className={`${action} ${team.left ? '' : 'text-danger'}`} disabled={!online || act.isPending} onClick={() => run(() => withdrawTeam(team.id, !team.left), team.left ? undefined : t('tournament.withdrawConfirm', { team: team.name }))}>
              {t(team.left ? 'tournament.unwithdraw' : 'tournament.withdraw')}
            </button>
          )}
        </div>
      )}
      {open && name !== null && (
        <form onSubmit={rename} noValidate className="flex flex-col gap-2">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} aria-label={t('tournament.teamName')} maxLength={40} autoComplete="off" autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setName(null)}>
              {t('profilePage.cancel')}
            </SecondaryButton>
            <SecondaryButton type="submit" disabled={!online || act.isPending || name.trim().length < 2}>
              {t('tournament.save')}
            </SecondaryButton>
          </div>
        </form>
      )}
      <ErrorNotice error={act.error} />
    </li>
  )
}
