import { Link, Navigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { PrimaryButton, SecondaryButton } from '@/components/ui'
import { isOpen, type GameDetailVM } from '@/data/games'
import { placesToAsk, type FoundTeamVM, type Level, type MatchVM, type OpenTeamVM } from '@/data/matches'
import { isGamePaused } from '@/data/plan'
import { useFindOpponents, useGame, useMatchAction, useOpenTeam, useSaveOpenTeam, useTeamPlan } from '@/data/queries'
import { shortDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { AskedTeams } from './AskedTeams'
import { ChallengeLink } from './ChallengeLink'
import { LevelChoice } from './LevelChoice'

/** Teams with "Aberta a desafios" near the pitch, for a match that has no opponent yet. Captain and admin only. */
export function FindOpponentPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  const { data: plan } = useTeamPlan(detail.data?.team.id ?? '')
  if (!detail.data) return <LoadingScreen query={detail} />
  const { game, role } = detail.data
  const { match } = game
  if (!role.isStaff || !match) return <Navigate to="/jogo/$eventId" params={{ eventId }} replace />
  // Not from the copy saved on this device: someone may have marked the pitch a moment ago.
  const checking = detail.isFetching && !game.venue.pin

  return (
    <DetailScreen
      header={
        <PageHeader
          title={t('opponents.title')}
          back={
            <Link to="/jogo/$eventId" params={{ eventId }} aria-label={t('common.back')} className={backLinkClass}>
              <BackIcon />
            </Link>
          }
        />
      }
    >
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <IconPin className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1 break-words text-sm font-semibold">
          {shortDate(game.startsAt)} · {time(game.startsAt)} · {game.venue.name}
        </div>
      </div>
      {match.linked || !isOpen(game) ? (
        <Notice>{t('opponents.closed')}</Notice>
      ) : isGamePaused(plan, game.startsAt) ? (
        <Notice tone="warn">{t('errors.team_paused')}</Notice>
      ) : checking ? (
        <p className="m-0 text-sm text-muted">{t('app.loading')}</p>
      ) : !game.venue.pin ? (
        <NotMarked detail={detail.data} />
      ) : (
        <Ready detail={detail.data} match={match} />
      )}
    </DetailScreen>
  )
}

/** Until the pitch is on the map there's nothing to be near to. */
function NotMarked({ detail: { game } }: { detail: GameDetailVM }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-warn-line bg-warn-bg p-3.5">
      <div>
        <h2 className="m-0 text-[15px] font-bold text-warn-ink">{t('find.notMarkedTitle', { venue: game.venue.name })}</h2>
        <p className="m-0 mt-1 text-[13px] leading-snug text-warn-ink">{t('opponents.notMarked')}</p>
      </div>
      <Link to="/jogo/$eventId/mapa" params={{ eventId: game.id }} search={{ para: 'adversario' }} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover">
        <IconPin size={18} />
        {t('game.markPin')}
      </Link>
    </div>
  )
}

function Ready({ detail, match }: { detail: GameDetailVM; match: MatchVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const settings = useOpenTeam(detail.team.id, online)
  if (!online) return <Notice tone="warn">{t('offline.needed')}</Notice>
  if (!settings.data) return settings.isError ? <Failed error={settings.error} again={() => void settings.refetch()} busy={settings.isFetching} /> : <p className="m-0 text-sm text-muted">{t('app.loading')}</p>
  if (!settings.data.level || !settings.data.adult) return <AboutUs teamId={detail.team.id} saved={settings.data} />
  return <Search detail={detail} match={match} />
}

function Failed({ error, again, busy }: { error: unknown; again: () => void; busy: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3">
      <ErrorNotice error={error} />
      <SecondaryButton type="button" onClick={again} disabled={busy}>
        {t('profile.retry')}
      </SecondaryButton>
    </div>
  )
}

/** Asked once: what the others see about this team, and that they're all adults. It doesn't open it to challenges. */
function AboutUs({ teamId, saved }: { teamId: string; saved: OpenTeamVM }) {
  const { t } = useTranslation()
  const save = useSaveOpenTeam(teamId)
  const [level, setLevel] = useState<Level | null>(saved.level)
  const [adult, setAdult] = useState(false)
  const { open, maxKm, days } = saved
  return (
    <Panel aria-labelledby="antes">
      <div>
        <h2 id="antes" className="m-0 text-base font-bold">
          {t('opponents.readyTitle')}
        </h2>
        <p className="m-0 mt-1 text-[13px] leading-snug text-muted">{t('opponents.readyText')}</p>
      </div>
      <LevelChoice value={level} onChange={setLevel} />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-snug">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="h-5 w-5 shrink-0 accent-[#C8F03C]" />
        {t('opponents.adult', { team: saved.team })}
      </label>
      <ErrorNotice error={save.error} />
      <PrimaryButton type="button" disabled={!level || !adult || save.isPending} onClick={() => level && save.mutate({ open, level, maxKm, days, adult: true })}>
        {t('opponents.ready')}
      </PrimaryButton>
    </Panel>
  )
}

function Search({ detail: { game, team }, match }: { detail: GameDetailVM; match: MatchVM }) {
  const { t } = useTranslation()
  const found = useFindOpponents(game.id, true)
  const ask = useMatchAction((api, ids: string[]) => api.challenge(game.id, ids))
  if (found.isError) return <Failed error={found.error} again={() => void found.refetch()} busy={found.isFetching} />
  const asked = match.asked ?? []
  const waiting = asked.some((a) => a.status === 'pending')
  const teams = found.data ?? []
  const places = placesToAsk(match)
  const atOnce = Math.min(places, teams.length)

  return (
    <>
      {match.opponent && <Notice>{t('opponents.named', { opponent: match.opponent })}</Notice>}
      <div role="status" className="text-[13px] leading-snug text-muted">
        {!found.data ? t('opponents.searching') : teams.length > 0 ? t('opponents.count', { count: teams.length }) : t(waiting ? 'opponents.noneLeft' : 'opponents.none')}
      </div>
      {teams.length > 0 && places === 0 && <Notice>{t('opponents.full')}</Notice>}
      {teams.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {teams.map((x) => (
            <Found key={x.id} team={x} disabled={ask.isPending || places === 0} onAsk={() => ask.mutate([[x.id]])} />
          ))}
        </ul>
      )}
      <ErrorNotice error={ask.error} />
      {atOnce > 1 && (
        <PrimaryButton type="button" disabled={ask.isPending} onClick={() => ask.mutate([teams.slice(0, atOnce).map((x) => x.id)])}>
          {t(atOnce === teams.length ? 'opponents.askAll' : 'opponents.askNearest', { count: atOnce })}
        </PrimaryButton>
      )}
      {teams.length > 0 && <p className="m-0 text-[13px] leading-snug text-soft">{t('opponents.firstCome')}</p>}

      {asked.length > 0 && (
        <section aria-labelledby="desafiadas" className="flex flex-col gap-2">
          <SectionLabel id="desafiadas" className="mt-1">
            {t('match.asked')}
          </SectionLabel>
          <AskedTeams gameId={game.id} teams={asked} />
        </section>
      )}

      {found.data && match.code && (
        <Panel aria-labelledby="conheces">
          <div>
            <h2 id="conheces" className="m-0 text-[15px] font-bold">
              {t('opponents.linkTitle')}
            </h2>
            <p className="m-0 mt-1 text-[13px] leading-snug text-muted">{t('opponents.linkText')}</p>
          </div>
          <ChallengeLink code={match.code} team={team.name} startsAt={game.startsAt} venue={game.venue.name} plain={teams.length > 0} />
        </Panel>
      )}
      <p className="m-0 text-xs leading-relaxed text-muted">{t('opponents.privacy')}</p>
    </>
  )
}

function Found({ team: x, disabled, onAsk }: { team: FoundTeamVM; disabled: boolean; onAsk: () => void }) {
  const { t } = useTranslation()
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="break-words text-[15px] font-semibold">{x.name}</div>
        <div className="mt-0.5 text-xs leading-snug text-soft">{[x.city, t(`opponents.band.${x.upToKm}`)].filter(Boolean).join(' · ')}</div>
        <div className="mt-0.5 text-xs leading-snug text-muted">{[t(`openTeam.level.${x.level}`), x.matches > 0 ? t('opponents.matches', { count: x.matches }) : t('opponents.noMatches')].join(' · ')}</div>
      </div>
      <button type="button" disabled={disabled} onClick={onAsk} aria-label={t('opponents.askTeam', { team: x.name })} className="h-10 min-w-[92px] shrink-0 rounded-full bg-accent px-3 text-[13px] font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
        {t('opponents.ask')}
      </button>
    </li>
  )
}
