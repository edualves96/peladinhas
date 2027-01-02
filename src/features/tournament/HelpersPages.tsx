import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { BackIcon, backLinkClass, DetailScreen, List, LoadingScreen, Notice, PageHeader, Panel, plainRowClass, RowText, SectionTitle, titleClass, Todo } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong } from '@/components/fields'
import { DangerButton, PrimaryButton, primaryClass, smallClass, TextInput } from '@/components/ui'
import { acceptHelp, addHelper, removeHelper, stopHelping } from '@/data/liveTournaments'
import { RefusedError } from '@/data/teams'
import { helperInviteLink, isOpenTournament, isWritable, MAX_HELPERS, tournamentLink, type HelperInviteVM, type HelperVM, type MyTournamentVM } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { useOnline } from '@/lib/useOnline'
import { useHelperInvite, useTournamentAction } from './hooks'
import { NeedsOnline, OwnerScreen } from './OwnerScreen'
import { LinkButtons, Parts } from './parts'
import { dayText } from './text'

/** The organiser's: who else writes results, such as the referees. Each person gets a link of their own. */
export function HelpersPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.step.helpers')}>
      {(tournament) => <Helpers tournament={tournament} />}
    </OwnerScreen>
  )
}

function Helpers({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const { helpers = [], state, code, name } = tournament
  const open = isOpenTournament(state)
  return (
    <>
      <p className="m-0 text-sm text-muted">{t('tournament.helpersText')}</p>
      {open && !code && <p className="m-0 text-sm text-muted">{t('tournament.helpersLater')}</p>}
      {open && (helpers.length < MAX_HELPERS ? <AddHelper id={tournament.id} /> : <Notice tone="warn">{t('errors.too_many_helpers')}</Notice>)}
      {helpers.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('tournament.helperCount', { count: helpers.length })}</SectionTitle>
          <List as="ul">
            {helpers.map((helper) => (
              <HelperRow key={helper.id} helper={helper} tournament={name} canInvite={open} />
            ))}
          </List>
        </section>
      )}
    </>
  )
}

function AddHelper({ id }: { id: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [name, setName] = useState('')
  const [bad, setBad] = useState(false)
  const add = useTournamentAction((who: string) => addHelper(id, who))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const wrong = name.trim().length < 2
    setBad(wrong)
    if (wrong) focusWrong(event.currentTarget)
    else add.mutate(name, { onSuccess: () => setName('') })
  }
  return (
    <Panel as="div">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <Field label={t('tournament.helperName')} error={bad && t('tournament.errorHelper')}>
          {(input) => (
            <TextInput
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setBad(false)
              }}
              placeholder={t('tournament.helperExample')}
              maxLength={40}
              autoComplete="off"
              {...input}
            />
          )}
        </Field>
        <ErrorNotice error={add.error} />
        <NeedsOnline />
        <PrimaryButton type="submit" disabled={add.isPending || !online}>
          {t('tournament.addHelper')}
        </PrimaryButton>
      </form>
    </Panel>
  )
}

function HelperRow({ helper, tournament, canInvite }: { helper: HelperVM; tournament: string; canInvite: boolean }) {
  const { t } = useTranslation()
  const online = useOnline()
  const remove = useTournamentAction(() => removeHelper(helper.id))
  const { name, code, account } = helper
  async function askToRemove() {
    if (await ask(t(code ? 'tournament.removeHelperLink' : 'tournament.removeHelperConfirm', { name }), t('tournament.removeHelper'))) remove.mutate(undefined)
  }
  return (
    <li>
      <div className={plainRowClass}>
        <RowText title={name}>{code ? <Todo>{t('tournament.waiting')}</Todo> : t('tournament.acceptedBy', { name: account })}</RowText>
        <button type="button" disabled={!online || remove.isPending} aria-label={t('tournament.removeHelperOf', { name })} onClick={() => void askToRemove()} className={`${smallClass} shrink-0 text-danger!`}>
          {t('tournament.removeHelper')}
        </button>
      </div>
      {((canInvite && code) || remove.error) && (
        <div className="flex flex-col gap-2 px-3.5 pb-3.5">
          {canInvite && code && <LinkButtons plain text={t('tournament.helperShare', { name: tournament })} url={helperInviteLink(code)} sendLabel={t('tournament.send')} />}
          <ErrorNotice error={remove.error} />
        </div>
      )}
    </li>
  )
}

/** What a helper's link opens, after logging in: which tournament it is and what they'll do. Nothing happens until they accept. */
export function HelperInvitePage({ code }: { code: string }) {
  const { t } = useTranslation()
  const query = useHelperInvite(code)
  const back = (
    <Link to="/torneios" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  const gone = query.error instanceof RefusedError
  if (!query.data && !gone) return <LoadingScreen query={query} />
  return <DetailScreen header={<PageHeader where={t('tournament.one')} back={back} />}>{query.data ? <HelperInvite code={code} invite={query.data} /> : <Notice tone="warn">{t('errors.helper_invite_not_found')}</Notice>}</DetailScreen>
}

function HelperInvite({ code, invite }: { code: string; invite: HelperInviteVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const accept = useTournamentAction(() => acceptHelp(code))
  const { id, tournament, venue, startsOn, organiser, state, joined, mine } = invite
  const published = isWritable(state) || state === 'ended' || state === 'cancelled'
  return (
    <>
      <Panel aria-labelledby="torneio" className="gap-1! text-center">
        <p className="m-0 text-base text-muted">{t('tournament.helpFrom', { name: organiser })}</p>
        <h1 id="torneio" className={titleClass}>
          {tournament}
        </h1>
        <p className="m-0 text-base text-muted">{[dayText(startsOn), venue].join(' · ')}</p>
      </Panel>
      {mine ? (
        <Notice>{t('tournament.helpMine')}</Notice>
      ) : joined ? (
        <Notice>{t(published ? 'tournament.helpJoined' : 'tournament.helpJoinedWait')}</Notice>
      ) : isOpenTournament(state) ? (
        <>
          <p className="m-0 text-base text-soft">{t('tournament.helpText', { name: organiser })}</p>
          <ErrorNotice error={accept.error} />
          <NeedsOnline />
          <PrimaryButton type="button" disabled={accept.isPending || !online} onClick={() => accept.mutate(undefined, { onSuccess: () => published && void navigate({ to: '/torneios/$id', params: { id }, replace: true }) })}>
            {t('tournament.helpAccept')}
          </PrimaryButton>
        </>
      ) : (
        <Notice tone="warn">{t(state === 'cancelled' ? 'tournament.pageCancelled' : 'tournament.inviteOver')}</Notice>
      )}
      {(mine || (joined && published)) && (
        <Link to="/torneios/$id" params={{ id }} className={primaryClass}>
          {t('tournament.openIt')}
        </Link>
      )}
    </>
  )
}

/** The tournament, for a helper: every match, each one a tap away from its result. */
export function HelperView({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const { id, name, venue, startsOn, state, format, code, lastDay, matches } = tournament
  // Leaves before anything refreshes, as when a tournament is deleted.
  const leave = useTournamentAction(async () => {
    await stopHelping(id)
    await navigate({ to: '/torneios', replace: true })
  })
  async function askToLeave() {
    if (await ask(t('tournament.stopHelpingConfirm'), t('tournament.stopHelping'))) leave.mutate(undefined)
  }
  return (
    <>
      <div>
        <h1 className={titleClass}>{name}</h1>
        <p className="m-0 mt-1 text-base text-muted">{[dayText(startsOn), venue, t(`tournament.formats.${format}`)].join(' · ')}</p>
      </div>
      {isWritable(state) ? (
        <Notice>{t('tournament.helperNote', { day: lastDay ? planDay(lastDay) : '' })}</Notice>
      ) : (
        <Notice tone="warn">{t(state === 'cancelled' ? 'tournament.pageCancelled' : `tournament.stateText.${state as 'ended'}`)}</Notice>
      )}
      {matches.length === 0 ? <p className="m-0 text-sm text-muted">{t('tournament.pageNoMatches')}</p> : <Parts tournament={tournament} id={id} />}
      <section className="mt-4 flex flex-col gap-2 border-t border-line pt-5">
        {code && state !== 'stopped' && <LinkButtons plain text={t('tournament.pageShare', { name })} url={tournamentLink(code)} sendLabel={t('tournament.sendPage')} />}
        <DangerButton type="button" disabled={!online || leave.isPending} onClick={() => void askToLeave()}>
          {t('tournament.stopHelping')}
        </DangerButton>
        <ErrorNotice error={leave.error} />
      </section>
    </>
  )
}
