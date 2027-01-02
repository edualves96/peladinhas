import { Link, Navigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, List, LoadingScreen, Notice, PageHeader, Panel, plainRowClass, RowText, Section, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { PrimaryButton, primaryClass, SecondaryButton, smallClass, smallPrimaryClass } from '@/components/ui'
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
  if (!detail.data) return <LoadingScreen query={detail} gone="game" />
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
      <p className="m-0 -mt-3 break-words text-base text-muted">
        {shortDate(game.startsAt)} · {time(game.startsAt)} · {game.venue.name}
      </p>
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
    <Panel aria-labelledby="falta-mapa">
      <div>
        <SectionTitle id="falta-mapa">{t('find.notMarkedTitle', { venue: game.venue.name })}</SectionTitle>
        <p className="m-0 mt-1 text-sm text-muted">{t('opponents.notMarked')}</p>
      </div>
      <Link to="/jogo/$eventId/mapa" params={{ eventId: game.id }} search={{ para: 'adversario' }} className={primaryClass}>
        <IconPin size={18} />
        {t('game.markPin')}
      </Link>
    </Panel>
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
        <SectionTitle id="antes">{t('opponents.readyTitle')}</SectionTitle>
        <p className="m-0 mt-1 text-sm text-muted">{t('opponents.readyText')}</p>
      </div>
      <LevelChoice value={level} onChange={setLevel} />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="h-5 w-5 shrink-0 accent-accent" />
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
      <p role="status" className="m-0 text-sm text-muted">
        {!found.data ? t('opponents.searching') : teams.length > 0 ? t('opponents.count', { count: teams.length }) : t(waiting ? 'opponents.noneLeft' : 'opponents.none')}
      </p>
      {teams.length > 0 && places === 0 && <Notice>{t('opponents.full')}</Notice>}
      {teams.length > 0 && (
        <List as="ul">
          {teams.map((x) => (
            <Found key={x.id} team={x} only={teams.length === 1} disabled={ask.isPending || places === 0} onAsk={() => ask.mutate([[x.id]])} />
          ))}
        </List>
      )}
      <ErrorNotice error={ask.error} />
      {atOnce > 1 && (
        <PrimaryButton type="button" disabled={ask.isPending} onClick={() => ask.mutate([teams.slice(0, atOnce).map((x) => x.id)])}>
          {t(atOnce === teams.length ? 'opponents.askAll' : 'opponents.askNearest', { count: atOnce })}
        </PrimaryButton>
      )}
      {teams.length > 0 && <p className="m-0 text-sm text-muted">{t('opponents.firstCome')}</p>}

      {asked.length > 0 && (
        <Section title={t('match.asked')}>
          <AskedTeams gameId={game.id} teams={asked} />
        </Section>
      )}

      {found.data && match.code && (
        <Panel aria-labelledby="conheces">
          <div>
            <SectionTitle id="conheces">{t('opponents.linkTitle')}</SectionTitle>
            <p className="m-0 mt-1 text-sm text-muted">{t('opponents.linkText')}</p>
          </div>
          <ChallengeLink code={match.code} team={team.name} startsAt={game.startsAt} venue={game.venue.name} plain={teams.length > 0} />
        </Panel>
      )}
      <p className="m-0 text-sm text-muted">{t('opponents.privacy')}</p>
    </>
  )
}

function Found({ team: x, only, disabled, onAsk }: { team: FoundTeamVM; only: boolean; disabled: boolean; onAsk: () => void }) {
  const { t } = useTranslation()
  return (
    <li className={plainRowClass}>
      <RowText title={x.name}>{[x.city, t(`opponents.band.${x.upToKm}`), t(`openTeam.level.${x.level}`), x.matches > 0 ? t('opponents.matches', { count: x.matches }) : t('opponents.noMatches')].filter(Boolean).join(' · ')}</RowText>
      <button type="button" disabled={disabled} onClick={onAsk} aria-label={t('opponents.askTeam', { team: x.name })} className={`${only ? smallPrimaryClass : smallClass} shrink-0`}>
        {t('opponents.ask')}
      </button>
    </li>
  )
}
