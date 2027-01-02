import { Link, useCanGoBack, useRouter } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, List, Loading, Notice, Panel, plainRowClass, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong } from '@/components/fields'
import { IconPin } from '@/components/icons'
import { SiteLinks } from '@/components/SiteLinks'
import { inputClass, Logo, PrimaryButton, primaryClass, secondaryClass, TextInput, textLinkClass } from '@/components/ui'
import { acceptTournamentInvite } from '@/data/liveTournaments'
import { useAlerts, useReadAlerts } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { isBeforeEnd, type TournamentInviteVM, type TournamentVM } from '@/data/tournaments'
import { useAuth } from '@/features/auth/AuthProvider'
import { euros } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { isValidDisplayName } from '@/lib/validation'
import { useTournamentAction, useTournamentInvite, useTournamentPage } from './hooks'
import { Parts, Prizes } from './parts'
import { dayText } from './text'

// The two pages that open without an account (see RootLayout). None of the app's own frame here: no tabs, no side
// menu, and nothing that a visitor has to wait for.

function PublicFrame({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  const { t } = useTranslation()
  useNoSearchEngines(title)
  return (
    <div className={`mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6 ${wide ? 'lg:max-w-4xl' : ''}`}>
      <header className="flex min-h-14 items-center gap-1 py-1.5">
        <Back />
        <Link to="/" aria-label={t('app.name')}>
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 flex-col gap-4">{children}</main>
      <footer className="mt-8 border-t border-line pt-4 text-center text-sm text-muted">
        {t('tournament.madeWith')}{' '}
        <Link to="/" className={textLinkClass}>
          {t('tournament.madeLink')}
        </Link>
        <SiteLinks pages={['/privacidade', '/contacto']} />
      </footer>
    </div>
  )
}

/**
 * To the screen this was opened from: with the app installed there's no other way out of here. Someone who's logged in and
 * came from outside, by an alert or a link, goes to their tournaments. A visitor who came by the link has nowhere to go back to.
 */
function Back() {
  const { t } = useTranslation()
  const router = useRouter()
  const cameFromHere = useCanGoBack()
  const { session } = useAuth()
  const look = `${backLinkClass} -ml-3`
  if (cameFromHere)
    return (
      <button type="button" onClick={() => router.history.back()} aria-label={t('common.back')} className={look}>
        <BackIcon />
      </button>
    )
  return session ? (
    <Link to="/torneios" aria-label={t('common.back')} className={look}>
      <BackIcon />
    </Link>
  ) : null
}

/** Whoever has the link sees it, but it's not for Google: the names of teams and people don't have to be found there. */
function useNoSearchEngines(title: string) {
  useEffect(() => {
    const before = document.title
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.append(meta)
    return () => {
      meta.remove()
      document.title = before
    }
  }, [])
  useEffect(() => {
    if (title) document.title = `${title} · 5aside`
  }, [title])
}

/** Loading, not there, or no connection. Never goes to Início: that would ask a visitor to log in. */
function Waiting({ query, gone }: { query: { error: unknown; isError: boolean; refetch: () => unknown }; gone: string }) {
  return query.error instanceof RefusedError ? <Notice tone="warn">{gone}</Notice> : <Loading query={query} />
}

const mapLink = (venue: string, address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || venue)}`

function Where({ venue, address }: { venue: string; address: string }) {
  return (
    <a href={mapLink(venue, address)} target="_blank" rel="noopener noreferrer" className={textLinkClass}>
      <IconPin size={18} className="shrink-0" />
      <span className="min-w-0 break-words">{[venue, address].filter(Boolean).join(', ')}</span>
    </a>
  )
}

/** The tournament's page: matches, tables, the knockout and the prizes. */
export function TournamentPublicPage({ code }: { code: string }) {
  const { t } = useTranslation()
  const query = useTournamentPage(code)
  return (
    <PublicFrame title={query.data?.name ?? ''} wide>
      <ReadAlerts code={code} />
      {query.data ? <Page tournament={query.data} /> : <Waiting query={query} gone={t('errors.tournament_not_found')} />}
    </PublicFrame>
  )
}

/** A captain's alerts open this page, and seeing it is reading them. Nothing for whoever isn't logged in. */
function ReadAlerts({ code }: { code: string }) {
  const id = useAlerts().data?.find((alert) => alert.page === code)?.tournament
  return id ? <ReadAlertsOf id={id} /> : null
}

function ReadAlertsOf({ id }: { id: string }) {
  useReadAlerts({ tournament: id })
  return null
}

function Page({ tournament }: { tournament: TournamentVM }) {
  const { t } = useTranslation()
  const [chosen, setTeam] = useState('')
  const { name, venue, address, startsOn, format, state, teams, matches } = tournament
  const team = teams.some((x) => x.id === chosen) ? chosen : ''
  const over = state === 'finished' || (state === 'ended' && Object.keys(tournament.podium).length > 0)
  const prizes = tournament.prizes.length > 0 || Object.keys(tournament.podium).length > 0
  return (
    <>
      <div>
        <h1 className="m-0 break-words font-display text-2xl font-bold">{name}</h1>
        <p className="m-0 mt-1 text-base text-muted">{[dayText(startsOn), t(`tournament.formats.${format}`), t('tournament.teams', { count: teams.length })].join(' · ')}</p>
        <Where venue={venue} address={address} />
      </div>
      {state === 'cancelled' && <Notice tone="warn">{t('tournament.pageCancelled')}</Notice>}
      {over && (
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('tournament.finalPlaces')}</SectionTitle>
          <Prizes tournament={tournament} />
        </section>
      )}
      {matches.length === 0 ? (
        <>
          <Notice>{t('tournament.pageNoMatches')}</Notice>
          <List as="ul">
            {teams.map((x) => (
              <li key={x.id} className={`${plainRowClass} break-words text-base font-semibold`}>
                {x.name}
              </li>
            ))}
          </List>
          {!over && <Prizes tournament={tournament} />}
        </>
      ) : (
        <Parts tournament={tournament} team={team} extra={prizes && !over ? [{ value: 'prizes', label: t('tournament.step.prizes'), content: <Prizes tournament={tournament} /> }] : []}>
          <select aria-label={t('tournament.follow')} value={team} onChange={(e) => setTeam(e.target.value)} className={`${inputClass} lg:max-w-sm`}>
            <option value="">{t('tournament.allTeams')}</option>
            {[...teams]
              .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </Parts>
      )}
    </>
  )
}

/** A team's invite. Accepting takes a name and one tap. Keeping it in an account comes after, for whoever wants one. */
export function TeamInvitePage({ code }: { code: string }) {
  const { t } = useTranslation()
  const query = useTournamentInvite(code)
  const invite = query.data
  return (
    <PublicFrame title={invite?.tournament ?? ''}>
      {invite ? <Invite code={code} invite={invite} /> : <Waiting query={query} gone={t('errors.tournament_invite_not_found')} />}
    </PublicFrame>
  )
}

function Invite({ code, invite }: { code: string; invite: TournamentInviteVM }) {
  const { t } = useTranslation()
  const { tournament, venue, address, startsOn, organiser, team, accepted, state } = invite
  const open = state !== 'left' && isBeforeEnd(state)
  const page = invite.code && (
    <Link to="/torneio/$code" params={{ code: invite.code }} className={secondaryClass}>
      {t('tournament.seePage')}
    </Link>
  )
  return (
    <>
      <Panel aria-labelledby="torneio" className="gap-1! text-center">
        <p className="m-0 text-base text-muted">{t('tournament.inviteFrom', { name: organiser })}</p>
        <h1 id="torneio" className="m-0 break-words font-display text-2xl font-bold">
          {tournament}
        </h1>
        <p className="m-0 text-base text-muted">{dayText(startsOn)}</p>
        <div>
          <Where venue={venue} address={address} />
        </div>
        <p className="m-0 mt-2 border-t border-line pt-3 text-sm text-muted">{t('tournament.yourTeam')}</p>
        <p className="m-0 break-words text-lg font-bold">{team}</p>
        {!!invite.entryCents && open && <p className="m-0 text-sm text-soft">{t('tournament.entry.price', { amount: euros(invite.entryCents) })}</p>}
      </Panel>
      {accepted ? (
        <>
          <Notice>{t(invite.code ? 'tournament.acceptedText' : 'tournament.acceptedWait')}</Notice>
          {page}
          <Panel aria-labelledby="guardar">
            <div>
              <SectionTitle id="guardar">{t('tournament.keepTitle')}</SectionTitle>
              <p className="m-0 mt-1 text-sm text-muted">{t('tournament.keepText')}</p>
            </div>
            <Link to="/torneios" search={{ convite: code }} className={primaryClass}>
              {t('tournament.keep')}
            </Link>
          </Panel>
        </>
      ) : open ? (
        <Accept code={code} />
      ) : (
        <>
          <Notice tone="warn">{t(state === 'left' ? 'tournament.inviteLeft' : state === 'cancelled' ? 'tournament.pageCancelled' : 'tournament.inviteOver')}</Notice>
          {page}
        </>
      )}
    </>
  )
}

function Accept({ code }: { code: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [name, setName] = useState('')
  const [bad, setBad] = useState(false)
  const accept = useTournamentAction(() => acceptTournamentInvite(code, name))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const wrong = !isValidDisplayName(name)
    setBad(wrong)
    if (wrong) focusWrong(event.currentTarget)
    else accept.mutate(undefined)
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field
        label={
          <span>
            {t('tournament.yourName')}
            <span className="block font-normal text-muted">{t('tournament.yourNameText')}</span>
          </span>
        }
        error={bad && t('errors.bad_name')}
      >
        {(input) => <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" {...input} />}
      </Field>
      <ErrorNotice error={accept.error} />
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <PrimaryButton type="submit" disabled={accept.isPending || !online}>
        {t('tournament.accept')}
      </PrimaryButton>
    </form>
  )
}
