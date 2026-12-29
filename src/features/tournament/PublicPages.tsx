import { Link, useCanGoBack, useRouter } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, Notice, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { SiteLinks } from '@/components/SiteLinks'
import { ErrorText, Logo, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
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
      <footer className="mt-8 border-t border-line pt-4 text-center text-xs leading-relaxed text-muted">
        {t('tournament.madeWith')}{' '}
        <Link to="/" className="font-semibold text-accent hover:text-accent-hover">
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
  const { t } = useTranslation()
  if (query.error instanceof RefusedError) return <Notice tone="warn">{gone}</Notice>
  if (!query.isError)
    return (
      <p role="status" className="m-0 py-10 text-center text-sm text-muted">
        {t('app.loading')}
      </p>
    )
  return (
    <div className="flex flex-col gap-4 py-10 text-center">
      <p className="m-0 text-soft">{t('app.loadError')}</p>
      <SecondaryButton type="button" onClick={() => void query.refetch()}>
        {t('profile.retry')}
      </SecondaryButton>
    </div>
  )
}

const mapLink = (venue: string, address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || venue)}`

function Where({ venue, address }: { venue: string; address: string }) {
  return (
    <a href={mapLink(venue, address)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-hover">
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
        <h1 className="m-0 break-words font-display text-[38px] font-bold leading-[1.02]">{name}</h1>
        <p className="m-0 mt-1.5 text-sm text-muted">{[dayText(startsOn), t(`tournament.formats.${format}`), t('tournament.teams', { count: teams.length })].join(' · ')}</p>
        <Where venue={venue} address={address} />
      </div>
      {state === 'cancelled' && <Notice tone="warn">{t('tournament.pageCancelled')}</Notice>}
      {over && (
        <section className="flex flex-col gap-2">
          <SectionLabel>{t('tournament.finalPlaces')}</SectionLabel>
          <Prizes tournament={tournament} />
        </section>
      )}
      {matches.length === 0 ? (
        <>
          <Notice>{t('tournament.pageNoMatches')}</Notice>
          <ul className="m-0 grid list-none gap-1.5 p-0 lg:grid-cols-2">
            {teams.map((x) => (
              <li key={x.id} className="break-words rounded-xl border border-line bg-surface px-3 py-2.5 text-[15px] font-semibold">
                {x.name}
              </li>
            ))}
          </ul>
          {!over && <Prizes tournament={tournament} />}
        </>
      ) : (
        <Parts tournament={tournament} team={team} extra={prizes && !over ? [{ value: 'prizes', label: t('tournament.step.prizes'), content: <Prizes tournament={tournament} /> }] : []}>
          <select aria-label={t('tournament.follow')} value={team} onChange={(e) => setTeam(e.target.value)} className="h-12 w-full rounded-xl border border-line bg-bg px-4 text-base text-ink outline-none focus:border-accent lg:max-w-sm">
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
    <Link to="/torneio/$code" params={{ code: invite.code }} className="flex h-12 items-center justify-center rounded-xl border border-line bg-surface text-[15px] font-semibold hover:bg-surface-2">
      {t('tournament.seePage')}
    </Link>
  )
  return (
    <>
      <section aria-labelledby="torneio" className="rounded-[14px] border border-line bg-surface p-5 text-center">
        <p className="m-0 text-sm text-muted">{t('tournament.inviteFrom', { name: organiser })}</p>
        <h1 id="torneio" className="m-0 mt-1.5 break-words font-display text-4xl font-bold leading-none">
          {tournament}
        </h1>
        <p className="m-0 mt-2.5 text-sm text-soft">{dayText(startsOn)}</p>
        <Where venue={venue} address={address} />
        <p className="m-0 mt-3 border-t border-line pt-3 text-[13px] text-muted">{t('tournament.yourTeam')}</p>
        <p className="m-0 mt-0.5 break-words text-lg font-bold">{team}</p>
        {!!invite.entryCents && open && <p className="m-0 mt-1.5 text-[13px] leading-snug text-soft">{t('tournament.entry.price', { amount: euros(invite.entryCents) })}</p>}
      </section>
      {accepted ? (
        <>
          <Notice>{t(invite.code ? 'tournament.acceptedText' : 'tournament.acceptedWait')}</Notice>
          {page}
          <section aria-labelledby="guardar" className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface p-3.5">
            <h2 id="guardar" className="m-0 text-base font-bold">
              {t('tournament.keepTitle')}
            </h2>
            <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.keepText')}</p>
            <Link to="/torneios" search={{ convite: code }} className="flex h-12 items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover">
              {t('tournament.keep')}
            </Link>
          </section>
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
  function submit(event: FormEvent) {
    event.preventDefault()
    const wrong = !isValidDisplayName(name)
    setBad(wrong)
    if (!wrong) accept.mutate(undefined)
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
        {t('tournament.yourName')}
        <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" />
        <span className="text-xs font-normal text-muted">{t('tournament.yourNameText')}</span>
      </label>
      {bad ? <ErrorText>{t('errors.bad_name')}</ErrorText> : <ErrorNotice error={accept.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <PrimaryButton type="submit" disabled={accept.isPending || !online}>
        {t('tournament.accept')}
      </PrimaryButton>
    </form>
  )
}
