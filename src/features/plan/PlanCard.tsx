import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { planState, type TeamPlanVM } from '@/data/plan'
import { useTeamPlan } from '@/data/queries'
import { planDay } from './text'

/** "Pago até 16 fev", "Em pausa"… */
export function planTitle(t: TFunction, plan: TeamPlanVM): string {
  const state = planState(plan)
  const day = plan.lastDay ? planDay(plan.lastDay) : ''
  switch (state) {
    case 'free':
      return t('plan.freeTeam')
    case 'off':
      return t('plan.nothing')
    case 'trial':
      return t('plan.trialUntil', { day })
    case 'paid':
      return t('plan.paidUntil', { day })
    case 'ended':
      return t('plan.endedOn', { day })
    case 'paused':
      return t('plan.paused')
  }
}

/** In Pagamentos: how long the team is paid for, and the way to the plan. Nothing while teams pay nothing. */
export function PlanCard({ teamId }: { teamId: string }) {
  const { t } = useTranslation()
  const { data: plan } = useTeamPlan(teamId)
  if (!plan?.on) return null
  const warn = ['ended', 'paused'].includes(planState(plan))
  return (
    <section aria-labelledby="plano" className="flex flex-col gap-2">
      <SectionLabel id="plano" className="mt-1">
        {t('plan.title')}
      </SectionLabel>
      <Link to="/plano/$teamId" params={{ teamId }} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
        <span className="min-w-0 flex-1">
          <span className={`block text-[15px] font-semibold ${warn ? 'text-warn' : ''}`}>{planTitle(t, plan)}</span>
          <span className="mt-0.5 block text-xs text-muted">{t('plan.places', { members: plan.members, places: plan.places })}</span>
        </span>
        <IconChevron className="shrink-0 text-muted" />
      </Link>
    </section>
  )
}
