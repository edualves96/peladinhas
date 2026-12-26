import { Link, useNavigate } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Avatar, backLinkClass, BackIcon, DetailScreen, LoadingScreen, PageHeader, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconChevron } from '@/components/icons'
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

const aboutLink = 'mt-1 inline-flex min-h-8 items-center gap-0.5 text-[13px] font-semibold text-accent hover:text-accent-hover'

/** One game's payment, or the plan's: my part, everyone's, and who still owes. */
export function PaymentPage({ paymentId }: { paymentId: string }) {
  const { t } = useTranslation()
  const detail = usePayment(paymentId)
  const asGuest = useGuestPayments()
  const remind = useRemindPayment(paymentId)
  useReadAlerts({ paymentId })

  // Not one of my teams', but I was found for that game and owe my part. Offline, only the saved list knows.
  if (!detail.data && (detail.error instanceof RefusedError || asGuest.data?.some((p) => p.id === paymentId))) return <GuestPaymentPage paymentId={paymentId} />
  if (!detail.data) return <LoadingScreen query={detail} />
  const { payment, team, role } = detail.data
  const { game, payer } = payment
  const total = euros(payment.totalCents)
  const mine = myDebt(payment)
  const someoneToRemind = payment.shares.some(canBeReminded)

  return (
    <DetailScreen header={<PageHeader title={`${t('money.title')} · ${team.name}`} back={<PaymentsBackLink />} />}>
      <div>
        <h1 className="m-0 font-display text-[30px] font-bold leading-[1.05]">{paymentTitle(t, payment, longDate)}</h1>
        <div className="mt-1.5 text-sm text-soft">{payer.isMe ? t('money.youPaid', { total }) : t('money.theyPaid', { name: payer.name, total })}</div>
        {game ? (
          <Link to="/jogo/$eventId" params={{ eventId: game.id }} className={aboutLink}>
            {[t(game.kind === 'game' ? 'teamHome.game' : 'teamHome.training'), time(game.startsAt), game.venue].join(' · ')}
            <IconChevron size={16} />
          </Link>
        ) : (
          <Link to="/plano/$teamId" params={{ teamId: team.id }} className={aboutLink}>
            {t('plan.see')}
            <IconChevron size={16} />
          </Link>
        )}
      </div>

      {mine && <MyPart paymentId={payment.id} payer={payer} amountCents={mine.amountCents} status={mine.status} places={placesText(t, mine)} />}
      {payer.isMe && <PaidBack payment={payment} />}

      <Panel aria-labelledby="quem" className="!gap-0">
        <SectionLabel id="quem" className="pb-1.5">
          {t('money.split', { count: payment.shares.reduce((n, s) => n + Number(s.plays) + s.guests, 0) })}
        </SectionLabel>
        <ul className="m-0 flex list-none flex-col p-0">
          {payment.shares.map((s) => (
            <Share key={s.id} share={s} canSettle={canSettle(payment, role, s)} mine={payer.isMe} forPlan={!game} />
          ))}
        </ul>
      </Panel>

      {canRemind(payment, role) && someoneToRemind && <RemindButton remindedAt={payment.remindedAt} remind={remind} />}
      <p className="m-0 text-xs leading-relaxed text-muted">{t('money.trackingOnly')}</p>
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
      <SectionLabel id="minha">{t('money.myPart')}</SectionLabel>
      <div>
        <div className={`font-display text-[40px] font-bold leading-none ${status === 'confirmed' ? 'text-accent' : 'text-warn'}`}>{euros(amountCents)}</div>
        <div className="mt-1.5 text-sm text-soft">
          {[places, status === 'owed' && t('money.payTo', { name: payer.name }), status === 'claimed_paid' && t(payer.inTeam ? 'money.waitingFor' : 'money.waitingForAdmin', { name: payer.name }), status === 'confirmed' && t('money.confirmed')]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      {status === 'owed' && (
        <button type="button" onClick={() => claim(true)} className="h-12 rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover">
          {t('money.claim')}
        </button>
      )}
      {status === 'claimed_paid' && (
        <button type="button" onClick={() => claim(false)} className="h-11 rounded-[10px] border border-line bg-surface-2 text-sm font-semibold hover:border-muted">
          {t('money.unclaim')}
        </button>
      )}
      <div role="status" className="contents">
        {waiting && <p className="m-0 text-[13px] font-semibold text-warn-ink">{t('money.waiting')}</p>}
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
      <SectionLabel id="recebido">{t('money.paidBack')}</SectionLabel>
      <div>
        <span className="font-display text-[40px] font-bold leading-none text-accent">{euros(paidCents)}</span>
        <span className="text-sm text-muted"> {t('money.ofTotal', { total: euros(dueCents) })}</span>
      </div>
      <div className="text-[13px] leading-snug text-soft">{settled ? t('money.allPaid') : claimed > 0 ? t('money.confirmBelow', { count: claimed }) : t('money.markBelow')}</div>
    </Panel>
  )
}

/** `mine`: I'm the one who paid the pitch, so it's my money. The admin can also answer for someone else. */
function Share({ share: s, canSettle, mine, forPlan }: { share: ShareVM; canSettle: boolean; mine: boolean; forPlan: boolean }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const places = placesText(t, s)
  const settle = usePaymentAction((api, action: SettleAction) => api.settle(s.id, action))
  const color = { owed: 'text-warn', claimed_paid: 'text-warn-ink', confirmed: 'text-accent' }[s.status]
  const button = (action: SettleAction, look: string) => {
    const label = t(mine ? `money.settle.${action}` : `money.settleFor.${action}`)
    return (
      <button type="button" disabled={!online || settle.isPending} onClick={() => settle.mutate([action])} aria-label={`${label}: ${s.name}`} className={`h-9 rounded-[10px] px-3 text-[13px] font-semibold disabled:opacity-50 ${look}`}>
        {label}
      </button>
    )
  }
  const primary = 'bg-accent font-bold text-bg hover:bg-accent-hover'
  const quiet = 'border border-line bg-surface-2 hover:border-muted'
  return (
    <li className="flex flex-col gap-2 border-t border-line py-2.5">
      <div className="flex items-center gap-2.5">
        <Avatar initials={s.initials} size={32} highlight={s.isMe} />
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-semibold">{s.isMe ? t('common.you') : s.name}</div>
          {(places || !s.inTeam) && <div className="text-xs text-muted">{[places, !s.inTeam && t(s.found ? 'money.found' : 'money.left')].filter(Boolean).join(' · ')}</div>}
        </div>
        <div className="shrink-0 text-right">
          <div className="text-sm font-semibold">{euros(s.amountCents)}</div>
          <div className={`text-xs font-semibold ${s.isPayer ? 'text-muted' : color}`}>{t(s.isPayer ? (forPlan ? 'money.paidPlan' : 'money.paidPitch') : `money.status.${s.status}`)}</div>
        </div>
      </div>
      {canSettle && (
        <div className="flex gap-2 pl-[42px]">
          {s.status === 'confirmed' ? button('undo', quiet) : button('received', s.status === 'claimed_paid' ? primary : quiet)}
          {s.status === 'claimed_paid' && button('not_received', quiet)}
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
    <section className="mt-2 flex flex-col gap-1 border-t border-line pt-3">
      <button
        type="button"
        disabled={!online || remove.isPending}
        onClick={() => window.confirm(question) && remove.mutate([], { onSuccess: () => void navigate({ to: '/pagamentos', replace: true }) })}
        className="h-10 self-start text-[13px] font-semibold text-danger underline-offset-4 hover:underline disabled:opacity-50"
      >
        {t(forPlan ? 'money.removeSplit' : 'money.remove')}
      </button>
      <p className="m-0 text-xs text-muted">{t(forPlan ? 'money.removeSplitNote' : 'money.removeNote')}</p>
      {!online && <p className="m-0 text-xs text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={remove.error} />
    </section>
  )
}
