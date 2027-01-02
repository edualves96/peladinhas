import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { DetailScreen, List, LoadingScreen, Notice, PageHeader, Panel, Section, titleClass } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, PrimaryButton } from '@/components/ui'
import { splitCents } from '@/data/money'
import type { PlanPaymentVM } from '@/data/plan'
import { usePlanAction, useTeam, useTeamPlan } from '@/data/queries'
import type { MemberVM } from '@/data/teams'
import { IS_DEMO } from '@/lib/demoMode'
import { euros } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { PlanBackLink } from './PlanPage'
import { planText } from './text'

/** After paying for the plan: who shares it. Everyone to start with, whoever paid included. */
export function SplitPlanPage({ teamId, paymentId }: { teamId: string; paymentId: string }) {
  const { t } = useTranslation()
  const plan = useTeamPlan(teamId)
  const team = useTeam(teamId)
  if (!plan.data) return <LoadingScreen query={plan} />
  if (!team.data) return <LoadingScreen query={team} />
  const payment = plan.data.payments?.find((p) => p.id === paymentId)
  return (
    <DetailScreen header={<PageHeader where={t('plan.splitTitle')} back={<PlanBackLink teamId={teamId} />} />}>
      {payment?.isMine && !payment.expenseId && payment.refundedCents === null ? <SplitForm payment={payment} members={team.data.members} /> : <Notice tone="warn">{t('plan.splitGone')}</Notice>}
    </DetailScreen>
  )
}

function SplitForm({ payment, members }: { payment: PlanPaymentVM; members: MemberVM[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  const split = usePlanAction((api, userIds: string[]) => api.splitPayment(payment.id, userIds))
  const [out, setOut] = useState<readonly string[]>([])
  const [error, setError] = useState(false)
  const people = members.filter((m) => !out.includes(m.id))
  const parts = people.length > 0 ? splitCents(payment.cents, people.map(() => 1)) : []
  const [least, most] = [Math.min(...parts), Math.max(...parts)]

  function submit(event: FormEvent) {
    event.preventDefault()
    const nobody = !people.some((m) => !m.isMe)
    setError(nobody)
    if (!nobody) split.mutate([people.map((m) => m.id)], { onSuccess: (id) => void navigate({ to: '/pagamentos/$paymentId', params: { paymentId: id }, replace: true }) })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div>
        <h1 className={titleClass}>{euros(payment.cents)}</h1>
        <p className="m-0 mt-1 text-base text-muted">{planText(t, payment)}</p>
      </div>
      <Section title={t('plan.splitWho')}>
        <List as="ul">
          {members.map((m) => {
            const on = !out.includes(m.id)
            return (
              <li key={m.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2 hover:bg-surface-2">
                  <input type="checkbox" checked={on} onChange={(e) => setOut(e.target.checked ? out.filter((id) => id !== m.id) : [...out, m.id])} className="h-5 w-5 shrink-0 accent-accent" />
                  <span className={`min-w-0 break-words text-base ${on ? '' : 'text-muted'}`}>{m.isMe ? t('common.you') : m.name}</span>
                </label>
              </li>
            )
          })}
        </List>
      </Section>
      <Panel as="div">
        <div role="status">
          <p className="m-0 text-sm text-muted">{t('recordPayment.places', { count: people.length })}</p>
          {parts.length > 0 && <p className="m-0 font-display text-xl font-bold">{least === most ? t('recordPayment.each', { amount: euros(least) }) : t('recordPayment.eachAbout', { least: euros(least), most: euros(most) })}</p>}
        </div>
      </Panel>
      {error ? <ErrorText>{t('errors.nobody_to_split')}</ErrorText> : <ErrorNotice error={split.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <PrimaryButton type="submit" disabled={!online || split.isPending}>
        {t(IS_DEMO ? 'plan.splitSaveDemo' : 'plan.splitSave')}
      </PrimaryButton>
    </form>
  )
}
