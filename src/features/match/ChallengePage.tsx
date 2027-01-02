import { Link, Navigate, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { List, LoadingScreen, Notice, Panel, titleClass } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Logo, PrimaryButton, primaryClass, quietLinkClass, SecondaryButton, secondaryClass, textLinkClass } from '@/components/ui'
import { mapUrl } from '@/data/games'
import { useChallenge, useMatchAction, useMyTeams, useReadAlerts, useSwitchTeam } from '@/data/queries'
import { euros, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { ChallengeLink } from './ChallengeLink'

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
    <Link to="/" className={secondaryClass}>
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
    <Link to="/jogo/$eventId" params={{ eventId: c.gameId }} className={primaryClass}>
      {t('challenge.seeGame')}
    </Link>
  )

  const leave = { onSuccess: () => void navigate({ to: '/', replace: true }) }

  async function say(yes: boolean) {
    if (!team || c.state !== 'open') return
    if (!yes) {
      if (await ask(t('challenge.confirmDecline', { team: c.team }), t('challenge.decline'))) decline.mutate([team.id], leave)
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
      <Panel aria-labelledby="desafio-equipa">
        <div className="text-center">
          <p className="m-0 text-base text-muted">{t('challenge.from')}</p>
          <h1 id="desafio-equipa" className={titleClass}>
            {c.team}
          </h1>
          <p className="m-0 mt-1 text-sm text-muted">{[c.city, c.captain && t('match.captain', { name: c.captain }), c.level && t(`openTeam.level.${c.level}`), c.matches !== undefined && (c.matches > 0 ? t('opponents.matches', { count: c.matches }) : t('opponents.noMatches'))].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="border-t border-line pt-3 text-base">
          <p className="m-0 font-semibold">
            {longDate(c.startsAt)} · {time(c.startsAt)}–{time(c.endsAt)}
          </p>
          <div className="flex items-center gap-3">
            <p className="m-0 min-w-0 flex-1 break-words">{[c.venue, c.address].filter(Boolean).join(', ')}</p>
            <a href={mapUrl({ name: c.venue, address: c.address })} target="_blank" rel="noreferrer" className={`${textLinkClass} -my-2.5 shrink-0`}>
              {t('game.map')}
            </a>
          </div>
          {team?.upToKm && <p className="m-0 text-sm text-muted">{t(`challenge.band.${team.upToKm}`)}</p>}
          <p className="m-0">{c.costCents > 0 ? t('challenge.price', { amount: euros(c.costCents) }) : t('game.free')}</p>
        </div>
      </Panel>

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
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-2 p-0 text-sm font-semibold text-soft">{t('challenge.which')}</legend>
              <List>
                {c.teams.map((x) => (
                  <label key={x.id} className="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-2 hover:bg-surface-2">
                    <input type="radio" name="equipa" checked={x.id === team.id} onChange={() => setChosen(x.id)} className="h-5 w-5 shrink-0 accent-accent" />
                    <span className="min-w-0 break-words text-base font-semibold">{x.name}</span>
                  </label>
                ))}
              </List>
            </fieldset>
          )}
          <ErrorNotice error={accept.error ?? decline.error ?? block.error} />
          {!online && <p className="m-0 text-center text-sm text-warn-ink">{t('offline.needed')}</p>}
          <div className="flex flex-col gap-2">
            {c.gameId ? (
              <SecondaryButton type="button" disabled={busy} onClick={() => void say(true)}>
                {t('challenge.acceptWith', { team: team.name })}
              </SecondaryButton>
            ) : (
              <PrimaryButton type="button" disabled={busy} onClick={() => void say(true)}>
                {t('challenge.accept')}
              </PrimaryButton>
            )}
            <p className="m-0 text-center text-sm text-muted">{t('challenge.acceptNote', { team: team.name })}</p>
          </div>
          {team.invited ? (
            <>
              <SecondaryButton type="button" disabled={busy} onClick={() => void say(false)}>
                {t('challenge.decline')}
              </SecondaryButton>
              <button type="button" disabled={busy} onClick={async () => (await ask(t('challenge.confirmBlock', { team: c.team }), t('challenge.blockIt'))) && block.mutate([team.id], leave)} className={`${quietLinkClass} -my-2 self-center`}>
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
          <Link to="/equipa/nova" search={{ desafio: code }} className={primaryClass}>
            {t('challenge.createTeam')}
          </Link>
          {goHome}
        </>
      )}
    </>,
  )
}
