import { Link, Navigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, SectionLabel, SlotsBar } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconClock, IconEuro, IconPin } from '@/components/icons'
import { PrimaryButton, SecondaryButton } from '@/components/ui'
import { mapUrl } from '@/data/games'
import { inviteChoices, isOver, type MyInviteVM } from '@/data/players'
import { useGuestPayments, useMyInvites, usePlayersAction } from '@/data/queries'
import { PitchBanner } from '@/features/game/PitchBanner'
import { GuestPaymentLink } from '@/features/money/GuestPayments'
import { IS_DEMO } from '@/lib/demoMode'
import { euros, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

/** A game of a team I'm not in, that I was invited to. Only what an outsider needs to decide: no names of who's playing. */
export function InvitedGamePage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const invites = useMyInvites()
  const payments = useGuestPayments()
  if (!invites.data) return <LoadingScreen query={invites} />
  const invite = invites.data.find((i) => i.gameId === eventId)
  // The copy saved on this device may be from before the invite.
  if (!invite) return invites.isFetching ? <LoadingScreen /> : <Navigate to="/" replace />
  const { team, startsAt, endsAt, details, cancelled } = invite
  const payment = payments.data?.find((p) => p.gameId === eventId)

  return (
    <DetailScreen
      header={
        <PageHeader
          title={`${t(invite.kind === 'game' ? 'teamHome.game' : 'teamHome.training')} · ${team}`}
          back={
            <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
              <BackIcon />
            </Link>
          }
        />
      }
    >
      <PitchBanner />
      <div>
        <div className={`font-display text-[30px] font-bold leading-[1.05] ${cancelled ? 'text-muted line-through' : ''}`}>
          {longDate(startsAt)} · {time(startsAt)}
        </div>
        {details && (
          <div className="mt-2.5 flex flex-col gap-1.5 text-sm text-soft">
            <div className="flex items-start gap-2">
              <IconPin className="mt-px shrink-0 text-muted" />
              <span className="min-w-0 flex-1 break-words">{[details.venue.name, details.venue.address].filter(Boolean).join(' · ')}</span>
              <a href={mapUrl(details.venue)} target="_blank" rel="noreferrer" className="-my-2 shrink-0 py-2 text-[13px] font-semibold text-accent hover:text-accent-hover">
                {t('game.map')}
              </a>
            </div>
            <div className="flex items-center gap-2">
              <IconClock className="shrink-0 text-muted" />
              {time(startsAt)}–{time(endsAt)}
            </div>
            <div className="flex items-center gap-2">
              <IconEuro className="shrink-0 text-muted" />
              {details.eachCents > 0 ? t('invited.price', { amount: euros(details.eachCents) }) : t('game.free')}
            </div>
          </div>
        )}
      </div>
      <Answer invite={invite} />
      {payment && (
        <section aria-labelledby="campo" className="flex flex-col gap-2">
          <SectionLabel id="campo">{t('money.title')}</SectionLabel>
          <GuestPaymentLink payment={payment} />
        </section>
      )}
    </DetailScreen>
  )
}

function Answer({ invite }: { invite: MyInviteVM }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const answer = usePlayersAction((api, accept: boolean) => api.answer(invite.gameId, accept))
  const { status, details, cancelled, team, invitedBy } = invite
  const can = inviteChoices(invite)
  const over = isOver(invite)
  const busy = !online || answer.isPending

  if (cancelled) return <Notice tone="warn">{t('invited.cancelled')}</Notice>
  if (!details) return <Notice tone="warn">{t(status === 'removed' ? 'invited.removed' : 'invited.full', { team })}</Notice>
  return (
    <Panel aria-labelledby="convite">
      <div>
        <h2 id="convite" className="m-0 text-base font-bold leading-snug">
          {status === 'accepted'
            ? t(over ? 'invited.played' : 'invited.accepted')
            : status === 'declined'
              ? t('invited.declined')
              : status === 'left'
                ? t('invited.left')
                : invitedBy
                  ? t('invited.title', { name: invitedBy, team })
                  : t('invited.titleNobody', { team })}
        </h2>
        {status === 'pending' && <p className="m-0 mt-1 text-[13px] leading-snug text-soft">{t('invited.text')}</p>}
        {status === 'accepted' && !over && invite.side && <p className="m-0 mt-1 text-sm font-semibold text-accent">{t(invite.side === 'bibs' ? 'game.youBibs' : 'game.youNoBibs')}</p>}
        {status === 'accepted' && !over && <p className="m-0 mt-1 text-[13px] leading-snug text-soft">{t(details.eachCents > 0 ? 'invited.acceptedText' : 'invited.acceptedFree')}</p>}
      </div>
      <div>
        <span className="font-display text-[42px] font-bold leading-none">{details.going}</span>
        <span className="text-[15px] text-muted"> {t('teamHome.confirmedOf', { min: details.minPlayers })}</span>
        <SlotsBar filled={details.going} total={details.minPlayers} className="mt-2" />
      </div>
      {can.accept && (
        <PrimaryButton type="button" disabled={busy} onClick={() => answer.mutate([true])}>
          {t(status === 'pending' ? 'invited.accept' : 'invited.acceptAfterAll')}
        </PrimaryButton>
      )}
      {can.decline && (
        <SecondaryButton type="button" disabled={busy} onClick={() => answer.mutate([false])}>
          {t('invited.decline')}
        </SecondaryButton>
      )}
      {can.leave && (
        <SecondaryButton type="button" disabled={busy} onClick={() => window.confirm(t('invited.confirmLeave')) && answer.mutate([false])}>
          {t('invited.leave')}
        </SecondaryButton>
      )}
      {!can.accept && !can.leave && !over && status !== 'accepted' && <p className="m-0 text-[13px] text-muted">{t(can.started ? 'game.started' : 'errors.game_complete')}</p>}
      <ErrorNotice error={answer.error} />
      {!online && (can.accept || can.leave) && <p className="m-0 text-sm text-warn-ink">{t('invited.needsOnline')}</p>}
    </Panel>
  )
}
