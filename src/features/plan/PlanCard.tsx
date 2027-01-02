import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowText, Section } from '@/components/bits'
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
    <Section title={t('plan.title')}>
      <List>
        <Link to="/plano/$teamId" params={{ teamId }} className={rowClass}>
          <RowText title={planTitle(t, plan)} className={warn ? 'text-warn' : ''}>
            {t('plan.places', { members: plan.members, places: plan.places })}
          </RowText>
          <RowArrow />
        </Link>
      </List>
    </Section>
  )
}
