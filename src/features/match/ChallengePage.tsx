import { Link, Navigate, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Notice } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconClock, IconEuro, IconPin } from '@/components/icons'
import { Logo, PrimaryButton, SecondaryButton } from '@/components/ui'
import { mapUrl } from '@/data/games'
import { useChallenge, useMatchAction, useMyTeams, useReadAlerts, useSwitchTeam } from '@/data/queries'
import { euros, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { ChallengeLink } from './ChallengeLink'

const linkButton = 'flex h-12 items-center justify-center rounded-xl text-[15px]'
const plainLink = `${linkButton} border border-line bg-surface font-semibold hover:bg-surface-2`

/** What a captain sees when they open another team's challenge, after logging in: who, when, where and how much. */
export function ChallengePage({ code }: { code: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const challenge = useChallenge(code)
  const accept = useMatchAction((api, teamId: string, terms: string) => api.accept(code, teamId, terms))
  const decline = useMatchAction((api, teamId: string) => api.decline(code, teamId))
  const block = useMatchAction((api, teamId: string) => api.block(teamId, code))
  const switchTeam = useSwitchTeam()
  // Kept up to date from here, so the game's page and Início already know the team when they open.
  useMyTeams()
  useReadAlerts({ challenge: code.toUpperCase() })
  const online = useOnline()
  const [chosen, setChosen] = useState<string | null>(null)

  if (!challenge.data) return <LoadingScreen query={challenge} />
  const c = challenge.data
  // A yes that was just given opens the game by itself, in the team that gave it.
  if (c.state !== 'open' && c.gameId && !accept.isPending && !accept.isSuccess) return <Navigate to="/jogo/$eventId" params={{ eventId: c.gameId }} replace />

  const goHome = (
    <Link to="/" className={plainLink}>
      {t('notFound.back')}
    </Link>
  )
  const page = (children: React.ReactNode) => (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 py-10">
      <div className="flex justify-center">
        <Logo size={36} />
      </div>
      {children}
    </main>
  )
  if (c.state !== 'open') {
    if (accept.isSuccess) return <LoadingScreen />
    return page(
      <>
        <Notice tone="warn">{t(c.state === 'not_found' ? 'challenge.notFound' : `challenge.${c.state}`)}</Notice>
        {goHome}
      </>,
    )
  }

  const team = c.teams.find((x) => x.id === chosen) ?? c.teams[0]
  const busy = !online || accept.isPending || decline.isPending || block.isPending
  const seeGame = c.gameId && (
    <Link to="/jogo/$eventId" params={{ eventId: c.gameId }} className={`${linkButton} bg-accent font-bold text-bg hover:bg-accent-hover`}>
      {t('challenge.seeGame')}
    </Link>
  )

  function say(yes: boolean) {
    if (!team || c.state !== 'open') return
    if (!yes) {
      if (window.confirm(t('challenge.confirmDecline', { team: c.team }))) decline.mutate([team.id], { onSuccess: () => void navigate({ to: '/', replace: true }) })
      return
    }
    accept.mutate([team.id, c.terms], {
      onSuccess: (eventId) => {
        switchTeam(team.id)
        void navigate({ to: '/jogo/$eventId', params: { eventId }, replace: true })
      },
    })
  }

  return page(
    <>
      <section aria-labelledby="desafio-equipa" className="rounded-[14px] border border-line bg-surface p-5">
        <div className="text-center">
          <p className="m-0 text-sm text-muted">{t('challenge.from')}</p>
          <h1 id="desafio-equipa" className="m-0 mt-1.5 break-words font-display text-4xl font-bold leading-none">
            {c.team}
          </h1>
          <p className="m-0 mt-2.5 text-sm text-soft">{[c.city, c.captain && t('match.captain', { name: c.captain }), c.level && t(`openTeam.level.${c.level}`), c.matches !== undefined && (c.matches > 0 ? t('opponents.matches', { count: c.matches }) : t('opponents.noMatches'))].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="mt-5 flex flex-col gap-2.5 border-t border-line pt-4 text-[15px]">
          <div className="flex items-center gap-2.5 font-semibold">
            <IconClock className="shrink-0 text-muted" />
            {longDate(c.startsAt)} · {time(c.startsAt)}–{time(c.endsAt)}
          </div>
          <div className="flex items-start gap-2.5">
            <IconPin className="mt-0.5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1 break-words">
              {[c.venue, c.address].filter(Boolean).join(' · ')}
              {team?.upToKm && <span className="mt-0.5 block text-[13px] text-muted">{t(`challenge.band.${team.upToKm}`)}</span>}
            </span>
            <a href={mapUrl({ name: c.venue, address: c.address })} target="_blank" rel="noreferrer" className="-my-2 shrink-0 py-2 text-[13px] font-semibold text-accent hover:text-accent-hover">
              {t('game.map')}
            </a>
          </div>
          <div className="flex items-center gap-2.5">
            <IconEuro className="shrink-0 text-muted" />
            {c.costCents > 0 ? t('challenge.price', { amount: euros(c.costCents) }) : t('game.free')}
          </div>
        </div>
      </section>

      {team ? (
        <>
          {/* Someone who runs both teams can still play one against the other, but that isn't why they opened their own link. */}
          {c.gameId && (
            <>
              <Notice>{t('challenge.ours')}</Notice>
              {seeGame}
            </>
          )}
          {c.teams.length > 1 && (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1.5 p-0 text-sm font-semibold text-soft">{t('challenge.which')}</legend>
              {c.teams.map((x) => (
                <label key={x.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border bg-surface px-3.5 py-2 ${x.id === team.id ? 'border-accent' : 'border-line hover:border-muted'}`}>
                  <input type="radio" name="equipa" checked={x.id === team.id} onChange={() => setChosen(x.id)} className="h-5 w-5 shrink-0 accent-[#C8F03C]" />
                  <span className="min-w-0 break-words text-[15px] font-semibold">{x.name}</span>
                </label>
              ))}
            </fieldset>
          )}
          <ErrorNotice error={accept.error ?? decline.error ?? block.error} />
          {!online && <p className="m-0 text-center text-sm text-warn-ink">{t('offline.needed')}</p>}
          <div className="flex flex-col gap-2">
            {c.gameId ? (
              <SecondaryButton type="button" disabled={busy} onClick={() => say(true)}>
                {t('challenge.acceptWith', { team: team.name })}
              </SecondaryButton>
            ) : (
              <PrimaryButton type="button" disabled={busy} onClick={() => say(true)}>
                {t('challenge.accept')}
              </PrimaryButton>
            )}
            <p className="m-0 text-center text-xs leading-relaxed text-muted">{t('challenge.acceptNote', { team: team.name })}</p>
          </div>
          {team.invited ? (
            <>
              <button type="button" disabled={busy} onClick={() => say(false)} className={`${plainLink} disabled:opacity-50`}>
                {t('challenge.decline')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => window.confirm(t('challenge.confirmBlock', { team: c.team })) && block.mutate([team.id], { onSuccess: () => void navigate({ to: '/', replace: true }) })}
                className="min-h-11 text-[13px] font-semibold text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50"
              >
                {t('challenge.block')}
              </button>
            </>
          ) : (
            !c.gameId && goHome
          )}
        </>
      ) : c.gameId ? (
        <>
          <Notice>{t('challenge.ours')}</Notice>
          {seeGame}
        </>
      ) : c.playsElsewhere ? (
        <>
          <Notice>{t('challenge.notStaff')}</Notice>
          <ChallengeLink code={code} team={c.team} startsAt={c.startsAt} venue={c.venue} />
          {goHome}
        </>
      ) : (
        <>
          <Notice>{t('challenge.noTeam')}</Notice>
          <Link to="/equipa/nova" search={{ desafio: code }} className={`${linkButton} bg-accent font-bold text-bg hover:bg-accent-hover`}>
            {t('challenge.createTeam')}
          </Link>
          {goHome}
        </>
      )}
    </>,
  )
}
