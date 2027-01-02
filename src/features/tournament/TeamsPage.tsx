import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { List, Notice, plainRowClass, Panel, RowText, SectionTitle, Todo } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong } from '@/components/fields'
import { IconMore } from '@/components/icons'
import { inputClass, PrimaryButton, SecondaryButton, smallClass, stepClass, TextInput } from '@/components/ui'
import { addTeams, confirmTeam, removeTeam, renameTeam, renewTeamInvite, withdrawTeam } from '@/data/liveTournaments'
import { hasBegun, isOpenTournament, teamInviteLink, teamNames, type MyTournamentVM, type TournamentTeamVM } from '@/data/tournaments'
import { shareLink } from '@/lib/share'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { NeedsOnline, OwnerScreen } from './OwnerScreen'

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
  const started = tournament.matches.some(hasBegun)
  const open = isOpenTournament(state)
  const sorted = [...teams].sort((a, b) => Number(a.left) - Number(b.left) || a.name.localeCompare(b.name, 'pt'))
  return (
    <>
      {open && !started && teams.length < places && <AddTeams tournament={tournament} />}
      {open && !started && teams.length >= places && <Notice tone="warn">{t(places === 32 ? 'tournament.fullMost' : 'tournament.full', { places })}</Notice>}
      {open && started && <p className="m-0 text-sm text-muted">{t('tournament.teamsClosed')}</p>}
      {teams.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('tournament.teams', { count: teams.length })}</SectionTitle>
          {open && <p className="m-0 text-sm text-muted">{t('tournament.inviteText')}</p>}
          <List as="ul">
            {sorted.map((team) => (
              <TeamRow key={team.id} tournament={tournament} team={team} canRemove={!started} />
            ))}
          </List>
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const refuse = (why: string) => {
      setProblem(why)
      focusWrong(form)
    }
    const long = names.find((name) => name.length < 2 || name.length > 40)
    if (names.length === 0) return refuse(t('tournament.errorTeams'))
    if (long) return refuse(t('tournament.errorTeamName', { name: long.slice(0, 45) }))
    if (teams.length + names.length > places) return refuse(t('tournament.errorTooMany', { count: places - teams.length }))
    setProblem(null)
    add.mutate(names, { onSuccess: () => setText('') })
  }

  return (
    <Panel aria-labelledby="juntar">
      <SectionTitle id="juntar">{t('tournament.addTeams')}</SectionTitle>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <Field label={t('tournament.addText')} error={problem}>
          {(input) => (
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setProblem(null)
              }}
              rows={Math.min(12, Math.max(3, text.split('\n').length + 1))}
              placeholder={t('tournament.addExample')}
              autoComplete="off"
              className={`${inputClass} resize-none py-3 font-normal`}
              {...input}
            />
          )}
        </Field>
        {drawn && <p className="m-0 text-sm text-warn-ink">{t('tournament.addRebuilds')}</p>}
        <ErrorNotice error={add.error} />
        <NeedsOnline />
        <PrimaryButton type="submit" disabled={add.isPending || !online}>
          {names.length > 0 ? t('tournament.add', { count: names.length }) : t('tournament.addTeams')}
        </PrimaryButton>
      </form>
    </Panel>
  )
}

/** One team: whether it's in, sending its invite, and the rest behind the three dots. */
function TeamRow({ tournament, team, canRemove }: { tournament: MyTournamentVM; team: TournamentTeamVM; canRemove: boolean }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const invite = tournament.invites[team.id]
  const act = useTournamentAction((run: () => Promise<void>) => run())
  const editable = isOpenTournament(tournament.state)
  const waiting = !team.left && !invite?.acceptedBy && !invite?.confirmed
  const status = team.left ? t('tournament.left') : invite?.acceptedBy ? t('tournament.acceptedBy', { name: invite.acceptedBy }) : t(invite?.confirmed ? 'tournament.confirmed' : 'tournament.waiting')
  const busy = !online || act.isPending
  const link = editable && waiting && invite ? teamInviteLink(invite.code) : null
  const run = (what: () => Promise<void>) => act.mutate(what, { onSuccess: () => setOpen(false) })
  const askAndRun = async (question: string, word: string, what: () => Promise<void>, danger = true) => {
    if (await ask(question, word, { danger })) run(what)
  }
  async function copy() {
    await navigator.clipboard?.writeText(link!).catch(() => undefined)
    setCopied(true)
  }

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
    <li>
      <div className={`${plainRowClass} pr-1.5`}>
        <RowText title={team.name} className={team.left ? 'text-muted line-through' : ''}>
          {waiting ? <Todo>{status}</Todo> : status}
        </RowText>
        {link && (
          <button type="button" aria-label={t('tournament.inviteOne', { team: team.name })} onClick={() => void shareLink(t('app.name'), t('tournament.inviteShare', { team: team.name, name: tournament.name }), link)} className={`${smallClass} shrink-0`}>
            {t('tournament.invite')}
          </button>
        )}
        {editable && (
          <button type="button" aria-expanded={open} aria-label={t('tournament.options', { name: team.name })} onClick={() => setOpen(!open)} className={stepClass}>
            <IconMore />
          </button>
        )}
      </div>
      {open && name === null && (
        <div className="grid grid-cols-2 gap-2 px-3.5 pb-3.5">
          {link && (
            <button type="button" className={smallClass} onClick={() => void copy()}>
              {t(copied ? 'team.copied' : 'team.copy')}
            </button>
          )}
          <button type="button" className={smallClass} disabled={busy} onClick={() => setName(team.name)}>
            {t('tournament.rename')}
          </button>
          {!team.left && !invite?.acceptedBy && (
            <button type="button" className={smallClass} disabled={busy} onClick={() => run(() => confirmTeam(team.id, !invite?.confirmed))}>
              {t(invite?.confirmed ? 'tournament.unconfirm' : 'tournament.confirm')}
            </button>
          )}
          {!team.left && (
            <button type="button" className={smallClass} disabled={busy} onClick={() => void askAndRun(t(invite?.acceptedBy ? 'tournament.renewConfirmAccepted' : 'tournament.renewConfirm', { name: invite?.acceptedBy, team: team.name }), t('team.renewIt'), () => renewTeamInvite(team.id), !!invite?.acceptedBy)}>
              {t('tournament.renew')}
            </button>
          )}
          {canRemove ? (
            <button type="button" className={`${smallClass} text-danger!`} disabled={busy} onClick={() => void askAndRun(t(tournament.drawn ? 'tournament.removeConfirmDrawn' : 'tournament.removeConfirm', { team: team.name }), t('tournament.removeHelper'), () => removeTeam(team.id))}>
              {t('tournament.remove')}
            </button>
          ) : team.left ? (
            <button type="button" className={smallClass} disabled={busy} onClick={() => run(() => withdrawTeam(team.id, false))}>
              {t('tournament.unwithdraw')}
            </button>
          ) : (
            <button type="button" className={`${smallClass} text-danger!`} disabled={busy} onClick={() => void askAndRun(t('tournament.withdrawConfirm', { team: team.name }), t('tournament.withdraw'), () => withdrawTeam(team.id, true))}>
              {t('tournament.withdraw')}
            </button>
          )}
        </div>
      )}
      {open && name !== null && (
        <form onSubmit={rename} noValidate className="flex flex-col gap-2 px-3.5 pb-3.5">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} aria-label={t('tournament.teamName')} maxLength={40} autoComplete="off" autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setName(null)}>
              {t('profilePage.cancel')}
            </SecondaryButton>
            <SecondaryButton type="submit" disabled={busy || name.trim().length < 2}>
              {t('tournament.save')}
            </SecondaryButton>
          </div>
        </form>
      )}
      {act.error && (
        <div className="px-3.5 pb-3.5">
          <ErrorNotice error={act.error} />
        </div>
      )}
    </li>
  )
}
