import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, SectionLabel } from '@/components/bits'
import { addDays, daysLeft, EXTRA_DAYS, MAX_PACKS, planState, PLACES_PER_PACK, type PlanPaymentVM, type PlanRequestVM, type TeamPlanVM } from '@/data/plan'
import { useReadAlerts, useTeamPlan } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { dateValue, euros } from '@/lib/format'
import { PayMonths, PayPlaces } from './PayPlan'
import { planTitle } from './PlanCard'
import { planDay, planText } from './text'

export function PlanBackLink({ teamId }: { teamId?: string }) {
  const { t } = useTranslation()
  const props = { 'aria-label': t('common.back'), className: backLinkClass, children: <BackIcon /> }
  return teamId ? <Link to="/plano/$teamId" params={{ teamId }} {...props} /> : <Link to="/pagamentos" {...props} />
}

/** With this many days left or fewer, the form to pay is already open. */
const SOON = 14

/** What the team pays for the app: until when, paying for more, and what was paid. `paymentId`: just back from paying that. */
export function PlanPage({ teamId, paymentId }: { teamId: string; paymentId?: string }) {
  const { t } = useTranslation()
  const [arrived, setArrived] = useState(false)
  const query = useTeamPlan(teamId, !!paymentId && !arrived)
  const plan = query.data
  const paid = plan?.payments?.find((p) => p.id === paymentId)
  if (paid && !arrived) setArrived(true)
  useReadAlerts({ planTeamId: teamId })

  if (!plan) return <LoadingScreen query={query} />
  const state = planState(plan)
  const canPay = plan.isAdmin && plan.on
  const waiting = plan.isAdmin && !!paymentId && !paid
  return (
    <DetailScreen header={<PageHeader title={t('plan.of', { team: plan.team.name })} back={<PlanBackLink />} />}>
      {plan.isAdmin && paid && <Confirmed teamId={teamId} payment={paid} members={plan.members} />}
      {waiting && <Confirming />}

      <section>
        <h2 className={`m-0 font-display text-[34px] font-bold leading-none ${state === 'paused' || state === 'ended' ? 'text-warn' : ''}`}>{planTitle(t, plan)}</h2>
        <p className="m-0 mt-2 text-sm leading-relaxed text-soft">{stateText(t, plan)}</p>
        {!plan.isAdmin && plan.on && <p className="m-0 mt-2 text-sm leading-relaxed text-soft">{t('plan.adminPays')}</p>}
        <p className="m-0 mt-2 text-[13px] text-muted">
          {[t('plan.places', { members: plan.members, places: plan.places }), plan.packs > 0 && t('plan.extraNow', { count: plan.packs * PLACES_PER_PACK })].filter(Boolean).join(', ')}
        </p>
      </section>

      {canPay && plan.request && <Asked request={plan.request} />}
      {/* Right after paying or asking, or with plenty of time left, the forms stay closed: nobody should do it twice by mistake. */}
      {canPay && (
        <PayForms key={`${plan.packs} ${plan.packsAhead} ${plan.lastDay} ${plan.request?.id}`} plan={plan} closed={waiting || !!paid || !!plan.request || (state === 'paid' && daysLeft(plan.lastDay!) > SOON)} />
      )}
      {!!plan.payments?.length && <History plan={plan} payments={plan.payments} />}
    </DetailScreen>
  )
}

function PayForms({ plan, closed }: { plan: TeamPlanVM; closed: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<'months' | 'places' | null>(closed ? null : 'months')
  const forPlaces = hasPaidTime(plan) && plan.packsAhead < MAX_PACKS ? plan : null
  const button = (form: 'months' | 'places', text: string) =>
    open !== form && (
      <button type="button" onClick={() => setOpen(form)} className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[15px] font-semibold hover:border-muted">
        {text}
      </button>
    )
  return (
    <>
      {open === 'months' && <PayMonths plan={plan} />}
      {open === 'places' && forPlaces && <PayPlaces plan={forPlaces} />}
      <div className="flex gap-2 empty:hidden">
        {button('months', t(plan.request ? 'plan.changeRequest' : plan.online ? 'plan.payMore' : 'plan.askMore'))}
        {forPlaces && button('places', t('plan.morePlaces'))}
      </div>
    </>
  )
}

const hasPaidTime = (plan: TeamPlanVM): plan is TeamPlanVM & { packMonths: number; lastDay: string } => plan.packMonths !== null && plan.lastDay !== null

function stateText(t: TFunction, plan: TeamPlanVM): string {
  const lastWorking = plan.lastDay ? planDay(addDays(plan.lastDay, EXTRA_DAYS)) : ''
  switch (planState(plan)) {
    case 'free':
      return t('plan.freeText')
    case 'off':
      return plan.launchDay && plan.launchDay > dateValue(new Date()) ? t('plan.launchText', { day: planDay(plan.launchDay) }) : t('plan.nothingText')
    case 'trial':
      return t('plan.trialText')
    case 'paid':
      return t('plan.paidText')
    case 'ended':
      return t('plan.endedText', { day: lastWorking })
    case 'paused':
      return plan.lastDay ? t('plan.pausedText', { day: lastWorking }) : t('plan.noPlanText')
  }
}

/** Back from Stripe's page, which may be faster than its message to us. It never says it's paid by itself. */
function Confirming() {
  const { t } = useTranslation()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 30_000)
    return () => clearTimeout(timer)
  }, [])
  return (
    <Notice tone="warn">
      <strong>{t(slow ? 'plan.slowTitle' : 'plan.confirming')}</strong> {t(slow ? 'plan.slowText' : 'plan.confirmingText')}
    </Notice>
  )
}

/** Sent to the Gestores, who answer by email. */
function Asked({ request }: { request: PlanRequestVM }) {
  const { t } = useTranslation()
  return (
    <Notice>
      <strong>
        {t('plan.asked')}: {planText(t, request)}, {euros(request.cents)}.
      </strong>{' '}
      {t('plan.askedText')}
    </Notice>
  )
}

// An offer from the Gestores cost nothing, so there's nothing to split.
const canSplit = (p: PlanPaymentVM, members: number) => p.isMine && !p.expenseId && p.refundedCents === null && p.cents > 0 && members > 1

const splitLink = 'flex h-12 items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-bold text-bg hover:bg-accent-hover'

function Confirmed({ teamId, payment, members }: { teamId: string; payment: PlanPaymentVM; members: number }) {
  const { t } = useTranslation()
  return (
    <section role="status" className="flex flex-col gap-3 rounded-[14px] border border-[#3b4a1c] bg-[#18200f] p-3.5 text-[#ddf59a]">
      <div>
        <div className="text-base font-bold">{t('plan.confirmed')}</div>
        <div className="mt-0.5 text-[13px]">{[euros(payment.cents), planText(t, payment)].join(' · ')}</div>
      </div>
      {canSplit(payment, members) && (
        <>
          <p className="m-0 text-[13px] leading-snug">{t(IS_DEMO ? 'plan.splitOfferDemo' : 'plan.splitOffer')}</p>
          <Link to="/plano/$teamId/dividir/$paymentId" params={{ teamId, paymentId: payment.id }} className={splitLink}>
            {t('plan.split')}
          </Link>
        </>
      )}
    </section>
  )
}

/**
 * What it covers, and what was given back. Until the launch the months wait, so there are no days to show yet. A team
 * that's free for good isn't using them, and its days would be a guess.
 */
export function PaymentDays({ plan, payment: p }: { plan: TeamPlanVM; payment: PlanPaymentVM }) {
  const { t } = useTranslation()
  return (
    <>
      {p.fromDay && p.toDay && !plan.free && <div className="mt-0.5 text-xs text-muted">{plan.on ? t('plan.covers', { from: planDay(p.fromDay), to: planDay(p.toDay) }) : t('plan.waiting')}</div>}
      {p.refundedCents !== null && <div className="mt-0.5 text-xs font-semibold text-warn">{p.refundedCents === 0 ? t('plan.undone') : t('plan.refunded', { amount: euros(p.refundedCents) })}</div>}
    </>
  )
}

/** Only for the admin. */
function History({ plan, payments }: { plan: TeamPlanVM; payments: PlanPaymentVM[] }) {
  const { t } = useTranslation()
  const { members } = plan
  const teamId = plan.team.id
  const link = 'inline-flex min-h-9 items-center text-[13px] font-semibold text-accent hover:text-accent-hover'
  return (
    <Panel aria-labelledby="pagos" className="!gap-0">
      <SectionLabel id="pagos" className="pb-1.5">
        {t('plan.history')}
      </SectionLabel>
      <ul className="m-0 flex list-none flex-col p-0">
        {payments.map((p) => (
          <li key={p.id} className="flex items-start justify-between gap-3 border-t border-line py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{planText(t, p)}</div>
              <div className="mt-0.5 break-words text-xs text-muted">{t(p.byHand ? 'plan.activatedOn' : p.isMine ? 'plan.paidByYou' : 'plan.paidOn', { day: planDay(dateValue(p.paidAt)), name: p.payer })}</div>
              <PaymentDays plan={plan} payment={p} />
              {p.expenseId ? (
                <Link to="/pagamentos/$paymentId" params={{ paymentId: p.expenseId }} className={link}>
                  {t('plan.seeSplit')}
                </Link>
              ) : (
                canSplit(p, members) && (
                  <Link to="/plano/$teamId/dividir/$paymentId" params={{ teamId, paymentId: p.id }} className={link}>
                    {t('plan.split')}
                  </Link>
                )
              )}
            </div>
            <span className="shrink-0 text-sm font-semibold">{p.cents === 0 ? t('plan.offer') : euros(p.cents)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
