import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { SecondaryButton } from '@/components/ui'
import { canFindPlayers, tally, type GameVM } from '@/data/games'
import { BANDS, type Band, type FoundPlayerVM, type InvitedPlayerVM, type InviteStatus } from '@/data/players'
import { useFindPlayers, useGame, usePlayersAction } from '@/data/queries'
import type { Role } from '@/data/teams'
import { IS_DEMO } from '@/lib/demoMode'
import { shortDate, time } from '@/lib/format'
import type { Position } from '@/lib/positions'
import { useOnline } from '@/lib/useOnline'

/** Players with "Aberto para jogo" near the pitch. Whoever accepts an invite joins this game as a guest. */
export function FindPlayerPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  if (!detail.data) return <LoadingScreen query={detail} />
  const { game, role } = detail.data
  const { going, missing } = tally(game)
  // Not from the copy saved on this device: someone may have marked the pitch a moment ago.
  const checking = detail.isFetching && !game.venue.pin

  return (
    <DetailScreen
      header={
        <PageHeader
          title={t('find.title')}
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
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">
            {shortDate(game.startsAt)} · {time(game.startsAt)} · {game.venue.name}
          </div>
          <div className="mt-0.5 text-xs text-muted">{t('find.summary', { going, min: game.minPlayers })}</div>
        </div>
        {missing > 0 && <span className="text-[13px] font-bold text-warn">{t('teamHome.missing', { count: missing })}</span>}
      </div>

      {!canFindPlayers(game) ? <Notice>{t(missing === 0 ? 'errors.game_complete' : 'find.closed')}</Notice> : checking ? <p className="m-0 text-sm text-muted">{t('app.loading')}</p> : game.venue.pin ? <Search game={game} /> : <NotMarked game={game} role={role} />}
      {!!game.invites?.length && <Invited players={game.invites} />}
      <p className="m-0 text-xs leading-relaxed text-muted">{t('find.privacy')}</p>
    </DetailScreen>
  )
}

/** Until the pitch is on the map there's nothing to be near to. */
function NotMarked({ game, role }: { game: GameVM; role: Role }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-warn-line bg-warn-bg p-3.5">
      <div>
        <h2 className="m-0 text-[15px] font-bold text-warn-ink">{t('find.notMarkedTitle', { venue: game.venue.name })}</h2>
        <p className="m-0 mt-1 text-[13px] leading-snug text-warn-ink">{t(role.isStaff ? 'find.notMarkedStaff' : 'find.notMarkedMember')}</p>
      </div>
      {role.isStaff && (
        <Link to="/jogo/$eventId/mapa" params={{ eventId: game.id }} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover">
          <IconPin size={18} />
          {t('game.markPin')}
        </Link>
      )}
    </div>
  )
}

function Search({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const [radius, setRadius] = useState<Band>(5)
  const found = useFindPlayers(game.id, online)
  const invite = usePlayersAction((api, ids: string[]) => api.invite(game.id, ids))
  if (!online) return <Notice tone="warn">{t('offline.needed')}</Notice>
  if (found.isError) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorNotice error={found.error} />
        <SecondaryButton type="button" onClick={() => void found.refetch()} disabled={found.isFetching}>
          {t('profile.retry')}
        </SecondaryButton>
      </div>
    )
  }
  const near = found.data?.filter((p) => p.upToKm <= radius) ?? []

  return (
    <>
      <div role="group" aria-label={t('find.radiusLabel')} className="flex gap-2">
        {BANDS.map((km) => (
          <button
            key={km}
            type="button"
            aria-pressed={km === radius}
            onClick={() => setRadius(km)}
            className={`h-10 flex-1 rounded-full border text-[13px] font-semibold ${km === radius ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-ink hover:border-muted'}`}
          >
            {t('find.radius', { km })}
          </button>
        ))}
      </div>

      <div role="status" className="text-[13px] leading-snug text-muted">
        {!found.data ? t('find.searching') : near.length > 0 ? t('find.count', { count: near.length, km: radius }) : t(game.invites?.some((i) => i.status === 'pending') ? 'find.noneLeft' : 'find.none', { km: radius })}
      </div>

      {near.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {near.map((p) => (
            <Found key={p.id} player={p} disabled={invite.isPending} onInvite={() => invite.mutate([[p.id]])} />
          ))}
        </ul>
      )}
      <ErrorNotice error={invite.error} />
      {near.length > 1 && (
        <button type="button" disabled={invite.isPending} onClick={() => invite.mutate([near.map((p) => p.id)])} className="h-[50px] w-full rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
          {t('find.inviteAll', { count: near.length })}
        </button>
      )}
      {near.length > 0 && <p className="m-0 text-[13px] leading-snug text-soft">{t('find.firstCome')}</p>}
    </>
  )
}

function Player({ player: p, note, children }: { player: { name: string; initials: string; position: Position | null }; note: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
      <Avatar initials={p.initials} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 break-words text-[15px] font-semibold">{p.name}</span>
          {p.position && (
            <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${p.position === 'gk' ? 'bg-warn text-bg' : 'bg-line text-soft'}`}>{t(`common.positionsShort.${p.position}`)}</span>
          )}
        </div>
        {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
      </div>
      {children}
    </li>
  )
}

function Found({ player: p, disabled, onInvite }: { player: FoundPlayerVM; disabled: boolean; onInvite: () => void }) {
  const { t } = useTranslation()
  return (
    <Player player={p} note={[t(`find.band.${p.upToKm}`), p.games > 0 ? t('find.games', { count: p.games }) : t('find.newPlayer')].join(' · ')}>
      <button type="button" disabled={disabled} onClick={onInvite} aria-label={t('find.inviteName', { name: p.name })} className="h-9 min-w-[92px] shrink-0 rounded-full bg-accent px-3 text-[13px] font-bold text-bg hover:bg-accent-hover disabled:opacity-50">
        {t('find.invite')}
      </button>
    </Player>
  )
}

const STATUS_COLOR: Record<InviteStatus, string> = { pending: 'text-warn', accepted: 'text-accent', declined: 'text-muted', left: 'text-danger', removed: 'text-muted', full: 'text-muted' }

function Invited({ players }: { players: InvitedPlayerVM[] }) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="convidados" className="flex flex-col gap-2">
      <SectionLabel id="convidados" className="mt-1">
        {t('find.invitedTitle')}
      </SectionLabel>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {players.map((p) => (
          <Player key={p.id} player={p} note="">
            <span className={`shrink-0 text-[13px] font-semibold ${STATUS_COLOR[p.status]}`}>{t(`find.status.${p.status}`)}</span>
          </Player>
        ))}
      </ul>
    </section>
  )
}
