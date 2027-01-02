import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { backLinkClass, BackIcon, DetailScreen, GoneScreen, List, LoadingScreen, Notice, PageHeader, Panel, Section } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { DangerButton, PrimaryButton, SecondaryButton } from '@/components/ui'
import { inviteChoices, isOver, type MyInviteVM } from '@/data/players'
import { useGuestPayments, useMyInvites, usePlayersAction } from '@/data/queries'
import { Confirmed } from '@/features/game/AnswerPanel'
import { GameHeading } from '@/features/game/GameHeading'
import { GuestPaymentLink } from '@/features/money/GuestPayments'
import { IS_DEMO } from '@/lib/demoMode'
import { euros } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

/** A game of a team I'm not in, that I was invited to. Only what an outsider needs to decide: no names of who's playing. */
export function InvitedGamePage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const invites = useMyInvites()
  const payments = useGuestPayments()
  if (!invites.data) return <LoadingScreen query={invites} />
  const invite = invites.data.find((i) => i.gameId === eventId)
  // The copy saved on this device may be from before the invite.
  if (!invite) return invites.isFetching ? <LoadingScreen /> : <GoneScreen what="game" />
  const { team, startsAt, endsAt, details, cancelled } = invite
  const payment = payments.data?.find((p) => p.gameId === eventId)

  return (
    <DetailScreen
      header={
        <PageHeader
          where={`${t(invite.kind === 'game' ? 'teamHome.game' : 'teamHome.training')} · ${team}`}
          back={
            <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
              <BackIcon />
            </Link>
          }
        />
      }
    >
      <GameHeading startsAt={startsAt} endsAt={endsAt} venue={details?.venue} cancelled={cancelled} cost={details && (details.eachCents > 0 ? t('invited.price', { amount: euros(details.eachCents) }) : t('game.free'))} />
      <Answer invite={invite} />
      {payment && (
        <Section title={t('money.title')}>
          <List>
            <GuestPaymentLink payment={payment} />
          </List>
        </Section>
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
        <h2 id="convite" className="m-0 text-base font-semibold">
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
        {status === 'pending' && <p className="m-0 mt-1 text-sm text-muted">{t('invited.text')}</p>}
        {status === 'accepted' && !over && invite.side && <p className="m-0 mt-1 text-sm font-semibold">{t(invite.side === 'bibs' ? 'game.youBibs' : 'game.youNoBibs')}</p>}
        {status === 'accepted' && !over && <p className="m-0 mt-1 text-sm text-muted">{t(details.eachCents > 0 ? 'invited.acceptedText' : 'invited.acceptedFree')}</p>}
      </div>
      <Confirmed going={details.going} min={details.minPlayers} />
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
        <DangerButton type="button" disabled={busy} onClick={async () => (await ask(t('invited.confirmLeave'), t('invited.leaveIt'))) && answer.mutate([false])}>
          {t('invited.leave')}
        </DangerButton>
      )}
      {!can.accept && !can.leave && !over && status !== 'accepted' && <p className="m-0 text-sm text-muted">{t(can.started ? 'game.started' : 'errors.game_complete')}</p>}
      <ErrorNotice error={answer.error} />
      {!online && (can.accept || can.leave) && <p className="m-0 text-sm text-warn-ink">{t('invited.needsOnline')}</p>}
    </Panel>
  )
}
