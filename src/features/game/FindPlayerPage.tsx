import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, List, LoadingScreen, Notice, PageHeader, Panel, plainRowClass, RowText, Section, SectionTitle, Todo } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { PrimaryButton, primaryClass, SecondaryButton, smallClass, smallPrimaryClass } from '@/components/ui'
import { canFindPlayers, tally, type GameVM } from '@/data/games'
import { BANDS, type Band, type FoundPlayerVM, type InvitedPlayerVM, type InviteStatus } from '@/data/players'
import { useFindPlayers, useGame, usePlayersAction } from '@/data/queries'
import type { Role } from '@/data/teams'
import { IS_DEMO } from '@/lib/demoMode'
import { shortDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

/** Players with "Aberto para jogo" near the pitch. Whoever accepts an invite joins this game as a guest. */
export function FindPlayerPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  if (!detail.data) return <LoadingScreen query={detail} gone="game" />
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
      <p className="m-0 -mt-3 break-words text-base text-muted">
        {shortDate(game.startsAt)} · {time(game.startsAt)} · {game.venue.name}
        <span className="block">
          {t('find.summary', { going, min: game.minPlayers })}
          {missing > 0 && (
            <>
              {' · '}
              <Todo>{t('teamHome.missing', { count: missing })}</Todo>
            </>
          )}
        </span>
      </p>

      {!canFindPlayers(game) ? <Notice>{t(missing === 0 ? 'errors.game_complete' : 'find.closed')}</Notice> : checking ? <p className="m-0 text-sm text-muted">{t('app.loading')}</p> : game.venue.pin ? <Search game={game} /> : <NotMarked game={game} role={role} />}
      {!!game.invites?.length && <Invited players={game.invites} />}
      <p className="m-0 text-sm text-muted">{t('find.privacy')}</p>
    </DetailScreen>
  )
}

/** Until the pitch is on the map there's nothing to be near to. */
function NotMarked({ game, role }: { game: GameVM; role: Role }) {
  const { t } = useTranslation()
  return (
    <Panel aria-labelledby="falta-mapa">
      <div>
        <SectionTitle id="falta-mapa">{t('find.notMarkedTitle', { venue: game.venue.name })}</SectionTitle>
        <p className="m-0 mt-1 text-sm text-muted">{t(role.isStaff ? 'find.notMarkedStaff' : 'find.notMarkedMember')}</p>
      </div>
      {role.isStaff && (
        <Link to="/jogo/$eventId/mapa" params={{ eventId: game.id }} className={primaryClass}>
          <IconPin size={18} />
          {t('game.markPin')}
        </Link>
      )}
    </Panel>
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
      <Choice label={t('find.radiusLabel')} value={radius} onChange={setRadius} options={BANDS.map((km) => ({ value: km, label: t('find.radius', { km }) }))} />

      <p role="status" className="m-0 text-sm text-muted">
        {!found.data ? t('find.searching') : near.length > 0 ? t('find.count', { count: near.length, km: radius }) : t(game.invites?.some((i) => i.status === 'pending') ? 'find.noneLeft' : 'find.none', { km: radius })}
      </p>

      {near.length > 0 && (
        <List as="ul">
          {near.map((p) => (
            <Found key={p.id} player={p} only={near.length === 1} disabled={invite.isPending} onInvite={() => invite.mutate([[p.id]])} />
          ))}
        </List>
      )}
      <ErrorNotice error={invite.error} />
      {near.length > 1 && (
        <PrimaryButton type="button" disabled={invite.isPending} onClick={() => invite.mutate([near.map((p) => p.id)])}>
          {t('find.inviteAll', { count: near.length })}
        </PrimaryButton>
      )}
      {near.length > 0 && <p className="m-0 text-sm text-muted">{t('find.firstCome')}</p>}
    </>
  )
}

function Found({ player: p, only, disabled, onInvite }: { player: FoundPlayerVM; only: boolean; disabled: boolean; onInvite: () => void }) {
  const { t } = useTranslation()
  const about = [p.position && t(`profile.positions.${p.position}`), t(`find.band.${p.upToKm}`), p.games > 0 ? t('find.games', { count: p.games }) : t('find.newPlayer')]
  return (
    <li className={plainRowClass}>
      <RowText title={p.name}>{about.filter(Boolean).join(' · ')}</RowText>
      <button type="button" disabled={disabled} onClick={onInvite} aria-label={t('find.inviteName', { name: p.name })} className={`${only ? smallPrimaryClass : smallClass} shrink-0`}>
        {t('find.invite')}
      </button>
    </li>
  )
}

const STATUS_COLOR: Record<InviteStatus, string> = { pending: 'text-warn', accepted: 'text-accent', declined: 'text-muted', left: 'text-danger', removed: 'text-muted', full: 'text-muted' }

function Invited({ players }: { players: InvitedPlayerVM[] }) {
  const { t } = useTranslation()
  return (
    <Section title={t('find.invitedTitle')}>
      <List as="ul">
        {players.map((p) => (
          <li key={p.id} className={plainRowClass}>
            <RowText title={p.name}>{p.position && t(`profile.positions.${p.position}`)}</RowText>
            <span className={`shrink-0 text-sm font-semibold ${STATUS_COLOR[p.status]}`}>{t(`find.status.${p.status}`)}</span>
          </li>
        ))}
      </List>
    </Section>
  )
}
