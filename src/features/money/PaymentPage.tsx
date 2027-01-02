import { Link, useNavigate } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { backLinkClass, BackIcon, DetailScreen, List, LoadingScreen, PageHeader, Panel, RowText, Section, SectionTitle, titleClass } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { PrimaryButton, quietLinkClass, SecondaryButton, smallClass, smallPrimaryClass, textLinkClass } from '@/components/ui'
import { canBeReminded, canRemind, canRemove, canSettle, myDebt, paymentTally, type PaymentVM, type SettleAction, type ShareStatus, type ShareVM } from '@/data/money'
import { useClaim, useGuestPayments, usePayment, usePaymentAction, useReadAlerts, useRemindPayment } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { RemindButton } from '@/features/notifications/RemindButton'
import { IS_DEMO } from '@/lib/demoMode'
import { euros, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { GuestPaymentPage } from './GuestPayments'
import { paymentTitle } from './paymentTitle'

export function PaymentsBackLink() {
  const { t } = useTranslation()
  return (
    <Link to="/pagamentos" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
}

/** One game's payment, or the plan's: my part, everyone's, and who still owes. */
export function PaymentPage({ paymentId }: { paymentId: string }) {
  const { t } = useTranslation()
  const detail = usePayment(paymentId)
  const asGuest = useGuestPayments()
  const remind = useRemindPayment(paymentId)
  useReadAlerts({ paymentId })

  // Not one of my teams', but I was found for that game and owe my part. Offline, only the saved list knows.
  if (!detail.data && (detail.error instanceof RefusedError || asGuest.data?.some((p) => p.id === paymentId))) return <GuestPaymentPage paymentId={paymentId} />
  if (!detail.data) return <LoadingScreen query={detail} gone="payment" />
  const { payment, team, role } = detail.data
  const { game, payer } = payment
  const total = euros(payment.totalCents)
  const mine = myDebt(payment)
  const someoneToRemind = payment.shares.some(canBeReminded)

  return (
    <DetailScreen header={<PageHeader where={`${t('money.title')} · ${team.name}`} back={<PaymentsBackLink />} />}>
      <div>
        <h1 className={titleClass}>{paymentTitle(t, payment, longDate)}</h1>
        <p className="m-0 mt-1 text-base text-muted">{payer.isMe ? t('money.youPaid', { total }) : t('money.theyPaid', { name: payer.name, total })}</p>
        {game ? (
          <Link to="/jogo/$eventId" params={{ eventId: game.id }} className={`${textLinkClass} -mb-2`}>
            {[t(game.kind === 'game' ? 'teamHome.game' : 'teamHome.training'), time(game.startsAt), game.venue].join(' · ')}
          </Link>
        ) : (
          <Link to="/plano/$teamId" params={{ teamId: team.id }} className={`${textLinkClass} -mb-2`}>
            {t('plan.see')}
          </Link>
        )}
      </div>

      {mine && <MyPart paymentId={payment.id} payer={payer} amountCents={mine.amountCents} status={mine.status} places={placesText(t, mine)} />}
      {payer.isMe && <PaidBack payment={payment} />}

      <Section title={t('money.split', { count: payment.shares.reduce((n, s) => n + Number(s.plays) + s.guests, 0) })}>
        <List as="ul">
          {payment.shares.map((s) => (
            <Share key={s.id} share={s} canSettle={canSettle(payment, role, s)} onlyOne={paymentTally(payment).claimed === 1} mine={payer.isMe} forPlan={!game} />
          ))}
        </List>
      </Section>

      {canRemind(payment, role) && someoneToRemind && <RemindButton remindedAt={payment.remindedAt} remind={remind} />}
      <p className="m-0 text-sm text-muted">{t('money.trackingOnly')}</p>
      {canRemove(payment, role) && <Remove payment={payment} />}
    </DetailScreen>
  )
}

/** "tu + 1 convidado", or who it's for when they didn't play. */
const placesText = (t: TFunction, { isMe, plays, guests }: ShareVM) =>
  guests === 0 ? null : t(!plays ? 'money.onlyGuests' : isMe ? 'money.meAndGuests' : 'money.withGuests', { count: guests })

/** What I owe, and "Já paguei". The same for the team and for a player found for one game. */
export function MyPart({ paymentId, payer, amountCents, status, places = null }: { paymentId: string; payer: { name: string; inTeam: boolean }; amountCents: number; status: ShareStatus; places?: string | null }) {
  const { t } = useTranslation()
  const { claim, waiting, refusal } = useClaim(paymentId)
  return (
    <Panel aria-labelledby="minha">
      <SectionTitle id="minha">{t('money.myPart')}</SectionTitle>
      <div>
        <div className={`font-display text-2xl font-bold ${status === 'confirmed' ? 'text-accent' : 'text-warn'}`}>{euros(amountCents)}</div>
        <div className="mt-1 text-base text-muted">
          {[places, status === 'owed' && t('money.payTo', { name: payer.name }), status === 'claimed_paid' && t(payer.inTeam ? 'money.waitingFor' : 'money.waitingForAdmin', { name: payer.name }), status === 'confirmed' && t('money.confirmed')]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      {status === 'owed' && (
        <PrimaryButton type="button" onClick={() => claim(true)}>
          {t('money.claim')}
        </PrimaryButton>
      )}
      {status === 'claimed_paid' && (
        <SecondaryButton type="button" onClick={() => claim(false)}>
          {t('money.unclaim')}
        </SecondaryButton>
      )}
      <div role="status" className="contents">
        {waiting && <p className="m-0 text-sm font-semibold text-warn-ink">{t('money.waiting')}</p>}
      </div>
      {refusal && <ErrorNotice error={new RefusedError(refusal)} />}
    </Panel>
  )
}

function PaidBack({ payment }: { payment: PaymentVM }) {
  const { t } = useTranslation()
  const { paidCents, dueCents, claimed, settled } = paymentTally(payment)
  return (
    <Panel aria-labelledby="recebido">
      <SectionTitle id="recebido">{t('money.paidBack')}</SectionTitle>
      <div>
        <span className="font-display text-2xl font-bold text-accent">{euros(paidCents)}</span>
        <span className="text-base text-muted"> {t('money.ofTotal', { total: euros(dueCents) })}</span>
      </div>
      <p className="m-0 -mt-2 text-sm text-muted">{settled ? t('money.allPaid') : claimed > 0 ? t('money.confirmBelow', { count: claimed }) : t('money.markBelow')}</p>
    </Panel>
  )
}

/** `mine`: I'm the one who paid the pitch, so it's my money. `onlyOne`: nobody else waits for an answer, so "Recebi" is what to do next. The admin can also answer for someone else. */
function Share({ share: s, canSettle, onlyOne, mine, forPlan }: { share: ShareVM; canSettle: boolean; onlyOne: boolean; mine: boolean; forPlan: boolean }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const places = placesText(t, s)
  const settle = usePaymentAction((api, action: SettleAction) => api.settle(s.id, action))
  const button = (action: SettleAction, look: string) => {
    const label = t(mine ? `money.settle.${action}` : `money.settleFor.${action}`)
    return (
      <button type="button" disabled={!online || settle.isPending} onClick={() => settle.mutate([action])} aria-label={`${label}: ${s.name}`} className={look}>
        {label}
      </button>
    )
  }
  return (
    <li className="flex flex-col gap-2 px-3.5 py-2.5">
      <div className="flex items-center gap-3">
        <RowText title={s.isMe ? t('common.you') : s.name}>{[places, !s.inTeam && t(s.found ? 'money.found' : 'money.left')].filter(Boolean).join(' · ')}</RowText>
        <div className="shrink-0 text-right">
          <div className="text-base font-semibold">{euros(s.amountCents)}</div>
          <div className={`text-sm ${s.isPayer || s.status === 'confirmed' ? 'text-muted' : 'font-semibold text-warn'}`}>{t(s.isPayer ? (forPlan ? 'money.paidPlan' : 'money.paidPitch') : `money.status.${s.status}`)}</div>
        </div>
      </div>
      {canSettle && (
        <div className="flex gap-2">
          {s.status === 'confirmed' ? button('undo', smallClass) : button('received', s.status === 'claimed_paid' && onlyOne ? smallPrimaryClass : smallClass)}
          {s.status === 'claimed_paid' && button('not_received', smallClass)}
        </div>
      )}
      <ErrorNotice error={settle.error} />
    </li>
  )
}

/** For a mistake: it's deleted, and then recorded again the right way. With the plan, only the split goes. */
function Remove({ payment }: { payment: PaymentVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  const remove = usePaymentAction((api) => api.remove(payment.id))
  const { paid, claimed } = paymentTally(payment)
  const marked = paid + claimed
  const forPlan = !payment.game
  const question = forPlan
    ? marked > 0 ? t('money.confirmRemoveSplitMarked', { count: marked }) : t('money.confirmRemoveSplit')
    : marked > 0 ? t('money.confirmRemoveMarked', { count: marked }) : t('money.confirmRemove')
  return (
    <section className="flex flex-col">
      <button
        type="button"
        disabled={!online || remove.isPending}
        onClick={async () => (await ask(question, t(forPlan ? 'money.removeSplitIt' : 'money.removeIt'))) && remove.mutate([], { onSuccess: () => void navigate({ to: '/pagamentos', replace: true }) })}
        className={`${quietLinkClass} self-start text-danger!`}
      >
        {t(forPlan ? 'money.removeSplit' : 'money.remove')}
      </button>
      <p className="m-0 -mt-1 text-sm text-muted">{t(forPlan ? 'money.removeSplitNote' : 'money.removeNote')}</p>
      {!online && <p className="m-0 mt-1 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={remove.error} />
    </section>
  )
}
