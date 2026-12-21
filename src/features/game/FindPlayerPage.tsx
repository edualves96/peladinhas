import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { IconPin } from '@/components/icons'
import { useAction, useFindPlayers } from '@/data/queries'
import { shortDate, time } from '@/lib/format'

const RADII = [2, 5, 10] as const

/** Players with "Aberto para jogo" near the pitch. Invited players who accept join this game as guests. */
export function FindPlayerPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const [radius, setRadius] = useState<(typeof RADII)[number]>(5)
  const found = useFindPlayers(eventId, radius)
  const invite = useAction((api, ids: string[]) => api.invitePlayers(eventId, ids))

  const header = (
    <PageHeader
      title={t('find.title')}
      back={
        <Link to="/jogo/$eventId" params={{ eventId }} aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  if (!found.data) return <LoadingScreen failed={found.isError} />
  const { card, players, invitedTotal, accepted } = found.data
  const notInvited = players.filter((p) => p.invite === 'none')

  return (
    <DetailScreen
      header={header}
      footer={
        <button
          type="button"
          disabled={notInvited.length === 0}
          onClick={() => invite.mutate([notInvited.map((p) => p.id)])}
          className="h-[50px] w-full rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover disabled:opacity-50"
        >
          {t('find.inviteAll', { count: notInvited.length })}
        </button>
      }
    >
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <IconPin className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">
            {shortDate(card.startsAt)} · {time(card.startsAt)} · {card.venueName}
          </div>
          <div className="mt-0.5 text-xs text-muted">{t('find.summary', { going: card.going, min: card.minPlayers })}</div>
        </div>
        {card.missing > 0 && <span className="text-[13px] font-bold text-warn">{t('teamHome.missing', { count: card.missing })}</span>}
      </div>

      <div role="group" aria-label={t('find.radiusLabel')} className="flex gap-2">
        {RADII.map((km) => (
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

      <div className="text-[13px] text-muted">{players.length ? t('find.count', { count: players.length, km: radius }) : t('find.none', { km: radius })}</div>

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {players.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
            <Avatar initials={p.initials} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-semibold">{p.name}</span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${p.position === 'gk' ? 'bg-warn text-bg' : 'bg-line text-soft'}`}>
                  {t(`common.positionsShort.${p.position}`)}
                </span>
              </div>
              <div className="mt-0.5 text-xs text-muted">{t('find.distance', { km: p.distanceKm, pct: p.attendancePct })}</div>
            </div>
            <button
              type="button"
              disabled={p.invite !== 'none'}
              aria-pressed={p.invite !== 'none'}
              onClick={() => invite.mutate([[p.id]])}
              className={`h-9 min-w-[92px] rounded-full border border-accent px-3 text-[13px] font-bold ${p.invite === 'none' ? 'bg-accent text-bg' : 'bg-transparent text-accent'}`}
            >
              {p.invite === 'accepted' ? t('find.accepted') : p.invite === 'pending' ? t('find.invited') : t('find.invite')}
            </button>
          </li>
        ))}
      </ul>

      {invitedTotal > 0 && <Notice>{t('find.status', { invited: invitedTotal, accepted })}</Notice>}

      <p className="m-0 text-xs leading-relaxed text-muted">{t('find.privacy')}</p>
    </DetailScreen>
  )
}
