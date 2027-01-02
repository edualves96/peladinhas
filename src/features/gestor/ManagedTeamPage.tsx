import { Link, Navigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { AppFrame, BackIcon, backLinkClass, List, Loading, Notice, PageHeader, Panel, Section, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong } from '@/components/fields'
import { DangerButton, quietLinkClass, SecondaryButton, TextInput, textLinkClass } from '@/components/ui'
import { dismissRequest, endPlan, refundByHand } from '@/data/liveManagers'
import type { ManagedTeam, ManagedTeamDetail } from '@/data/managers'
import { addDays, EXTRA_DAYS, planState, type PlanPaymentVM, type TeamPlanVM } from '@/data/plan'
import { useReadAlerts } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { PaymentDays } from '@/features/plan/PlanPage'
import { planDay, planText } from '@/features/plan/text'
import { dateValue, euros, eurosText, parseEuros, relativeDay } from '@/lib/format'
import { ActivateForm } from './ActivateForm'
import { refused, useGestorAction, useManagedTeam, type Outcome } from './hooks'
import { LogList } from './LogPage'
import { OffNotice } from './Shell'
import { managedTitle } from './TeamsPage'

/** One team: what it has, what it asked for, and activating or ending its plan. */
export function ManagedTeamPage({ teamId }: { teamId: string }) {
  const { t } = useTranslation()
  const query = useManagedTeam(teamId)
  const [outcome, setOutcome] = useState<Outcome>({})
  useReadAlerts({ planTeamId: teamId })
  const team = query.data
  function onDone(next: Outcome) {
    setOutcome(next)
    window.scrollTo({ top: 0 }) // where the message is
  }
  const back = (
    <Link to="/gestor/equipas" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  // It was closed, or the address isn't a team's.
  if (query.error instanceof RefusedError && query.error.code === 'team_not_found') return <Navigate to="/gestor/equipas" replace />
  return (
    <AppFrame>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:max-w-5xl lg:pt-4">
        <PageHeader title={team?.plan.team.name ?? ''} back={back} />
        {!team ? (
          <main className="px-4">
            <Loading query={query} />
          </main>
        ) : (
          <main className="grid flex-1 content-start gap-4 px-4 pb-6 pt-1 lg:grid-cols-2 lg:items-start">
            {!team.launched && (
              <div className="lg:col-span-2">
                <OffNotice launchDay={team.plan.launchDay} />
              </div>
            )}
            {/* Two columns on a computer. On a phone just one, with the past at the end. */}
            <div className="flex min-w-0 flex-col gap-4 max-lg:contents">
              <About team={team} />
              {!!team.plan.payments?.length && <Payments plan={team.plan} payments={team.plan.payments} onDone={onDone} />}
              <Section title={t('gestor.log')} className="max-lg:order-1">
                <LogList entries={team.log} />
              </Section>
            </div>
            <div className="flex min-w-0 flex-col gap-4 max-lg:contents">
              {(outcome.text || outcome.error || team.request) && (
                <div className="flex flex-col gap-4 max-lg:order-first">
                  {outcome.text && <Notice>{outcome.text}</Notice>}
                  <ErrorNotice error={outcome.error ?? null} />
                  {team.request && <Asked team={team} />}
                </div>
              )}
              {/* A new form after each change, so nothing is activated twice by mistake. */}
              <ActivateForm key={`${team.log[0]?.id} ${team.request?.id}`} team={team} onDone={onDone} />
              {canEnd(team.plan) && <End key={team.log[0]?.id} team={team} onDone={onDone} />}
            </div>
          </main>
        )}
      </div>
    </AppFrame>
  )
}

function About({ team: { plan, city, createdAt, admin } }: { team: ManagedTeamDetail }) {
  const { t } = useTranslation()
  const warn = ['ended', 'paused'].includes(planState(plan))
  const subject = encodeURIComponent(t('gestor.subject', { team: plan.team.name }))
  return (
    <section>
      <h2 className={`m-0 font-display text-lg font-bold ${warn ? 'text-warn' : ''}`}>{managedTitle(t, plan)}</h2>
      <p className="m-0 mt-1 text-sm text-muted">
        {[t('gestor.members', { members: plan.members, places: plan.places }), city, t('gestor.since', { day: planDay(dateValue(createdAt)) })].filter(Boolean).join(' · ')}
      </p>
      <p className="m-0 mt-2 text-sm">
        {t('gestor.adminLabel')}: <strong>{admin.name}</strong>
      </p>
      <a href={`mailto:${admin.email}?subject=${subject}`} className={`${textLinkClass} break-all`}>
        {t('gestor.writeTo', { email: admin.email })}
      </a>
    </section>
  )
}

function Asked({ team: { plan, admin, request } }: { team: ManagedTeam }) {
  const { t } = useTranslation()
  const dismiss = useGestorAction(dismissRequest)
  async function askToDismiss() {
    if (await ask(t('gestor.dismissConfirm', { team: plan.team.name }), t('gestor.dismiss'), { danger: false })) dismiss.mutate(request!.id)
  }
  return (
    <Panel aria-labelledby="pedido" className="gap-2!">
      <div>
        <SectionTitle id="pedido">{t('gestor.asks', { what: planText(t, request!), amount: euros(request!.cents) })}</SectionTitle>
        <p className="m-0 mt-0.5 text-sm text-muted">{t('gestor.askedOn', { name: admin.name, when: relativeDay(request!.askedAt) })}</p>
      </div>
      <ErrorNotice error={dismiss.error} />
      <button type="button" disabled={dismiss.isPending} onClick={() => void askToDismiss()} className={`${quietLinkClass} -mb-2 self-start`}>
        {t('gestor.dismiss')}
      </button>
    </Panel>
  )
}

/** The same as private.end_plan(): days still to come, being free for good, or months waiting for the launch. */
const canEnd = (plan: TeamPlanVM) => plan.free || (plan.on ? !!plan.lastDay && plan.lastDay > dateValue(new Date()) : plan.packMonths !== null)

function End({ team: { plan, launched }, onDone }: { team: ManagedTeamDetail; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const end = useGestorAction((text: string) => endPlan(plan.team.id, text))
  if (!open) {
    return (
      <DangerButton type="button" onClick={() => setOpen(true)}>
        {t('gestor.end')}
      </DangerButton>
    )
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    end.mutate(note, { onSuccess: () => onDone({ text: t('gestor.ended') }), onError: (error) => refused(error) && onDone({ error }) })
  }
  const lastWorking = planDay(addDays(dateValue(new Date()), EXTRA_DAYS))
  return (
    <Panel aria-labelledby="desativar">
      <SectionTitle id="desativar">{t('gestor.endTitle')}</SectionTitle>
      <p className="m-0 text-sm text-muted">
        {launched ? t('gestor.endText', { day: lastWorking }) : t('gestor.endOffText')} {!plan.free && t('gestor.endMoney')}
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label={t('gestor.note')}>{() => <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />}</Field>
        <ErrorNotice error={refused(end.error) ? null : end.error} />
        <div className="flex gap-2">
          <SecondaryButton type="button" onClick={() => setOpen(false)}>
            {t('gestor.cancel')}
          </SecondaryButton>
          <DangerButton type="submit" disabled={end.isPending}>
            {t(end.isPending ? 'gestor.ending' : 'gestor.end')}
          </DangerButton>
        </div>
      </form>
    </Panel>
  )
}

function Payments({ plan, payments, onDone }: { plan: TeamPlanVM; payments: PlanPaymentVM[]; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [refunding, setRefunding] = useState<string | null>(null)
  return (
    <Section title={t('gestor.payments')} className="max-lg:order-1">
      <List as="ul">
        {payments.map((p) => (
          <li key={p.id} className="px-3.5 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-semibold">{planText(t, p)}</div>
                <div className="mt-0.5 break-words text-sm text-muted">{t(p.byHand ? 'gestor.byHand' : 'gestor.byStripe', { day: planDay(dateValue(p.paidAt)), name: p.payer })}</div>
                <PaymentDays plan={plan} payment={p} />
              </div>
              <span className="shrink-0 text-base font-semibold">{p.cents === 0 ? t('plan.offer') : euros(p.cents)}</span>
            </div>
            {/* Stripe's are given back in Stripe. */}
            {p.byHand &&
              p.refundedCents === null &&
              (refunding === p.id ? (
                <Refund payment={p} onCancel={() => setRefunding(null)} onDone={onDone} />
              ) : (
                <button type="button" onClick={() => setRefunding(p.id)} className={`${textLinkClass} -mb-2`}>
                  {t(p.cents === 0 ? 'gestor.undo' : 'gestor.refund')}
                </button>
              ))}
          </li>
        ))}
      </List>
    </Section>
  )
}

/** Money given back by hand, or undoing an activation that was a mistake. */
function Refund({ payment, onCancel, onDone }: { payment: PlanPaymentVM; onCancel: () => void; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [amount, setAmount] = useState(eurosText(payment.cents))
  const [note, setNote] = useState('')
  const [bad, setBad] = useState(false)
  const refund = useGestorAction((cents: number) => refundByHand(payment.id, cents, note))
  const offer = payment.cents === 0
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cents = offer ? 0 : parseEuros(amount)
    const wrong = cents === null || cents > payment.cents || (cents === 0 && !offer)
    setBad(wrong)
    if (wrong) focusWrong(event.currentTarget)
    else refund.mutate(cents, { onSuccess: () => onDone({ text: t('gestor.activatedOff') }), onError: (error) => refused(error) && onDone({ error }) })
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-3 border-t border-line pt-3">
      <p className="m-0 text-sm text-muted">{t(offer ? 'gestor.undoText' : 'gestor.refundText')}</p>
      {!offer && (
        <Field label={t('gestor.refundAmount')} error={bad && t('gestor.refundBad', { amount: euros(payment.cents) })}>
          {(input) => <TextInput inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" {...input} />}
        </Field>
      )}
      <Field label={t('gestor.note')}>{() => <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />}</Field>
      <ErrorNotice error={refused(refund.error) ? null : refund.error} />
      <div className="flex gap-2">
        <SecondaryButton type="button" onClick={onCancel}>
          {t('gestor.cancel')}
        </SecondaryButton>
        <SecondaryButton type="submit" disabled={refund.isPending}>
          {t(offer ? 'gestor.undo' : 'gestor.refundSave')}
        </SecondaryButton>
      </div>
    </form>
  )
}
