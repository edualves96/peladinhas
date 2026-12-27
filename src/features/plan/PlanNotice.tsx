import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { DetailScreen, Notice, PageHeader } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { addDays, daysLeft, EXTRA_DAYS, planState, type TeamPlanVM } from '@/data/plan'
import { useTeamPlan } from '@/data/queries'
import type { ReactNode } from 'react'
import { planDay } from './text'

/** From how many days before the end the admin sees it on Início. */
const SOON = 7

/** What there is to say about the plan right now, if anything. Only the pause concerns the whole team. */
function useNotice(plan: TeamPlanVM | undefined): { title: string; text?: string } | null {
  const { t } = useTranslation()
  if (!plan) return null
  const { isAdmin, lastDay, launchDay } = plan
  const state = planState(plan)
  if (state === 'paused') return { title: t('plan.noticePaused'), text: t(!isAdmin ? 'plan.noticePausedMember' : plan.request ? 'plan.noticeAsked' : plan.online ? 'plan.noticePausedAdmin' : 'plan.noticePausedAsk') }
  if (!isAdmin) return null
  if (state === 'off' && launchDay) return { title: t('plan.noticeLaunch'), text: t('plan.launchText', { day: planDay(launchDay) }) }
  if (state === 'ended') return { title: t('plan.noticeEnded', { day: planDay(addDays(lastDay!, EXTRA_DAYS)) }) }
  if (state !== 'trial' && state !== 'paid') return null
  const left = daysLeft(lastDay!)
  if (left > SOON) return null
  const when = left === 0 ? t('plan.today') : left === 1 ? t('plan.tomorrow') : `a ${planDay(lastDay!)}`
  return { title: t(state === 'trial' ? 'plan.noticeTrial' : 'plan.noticePaid', { when }) }
}

/** On Início and Equipa: the plan is about to end, or the team is paused. Leads to the plan. */
export function PlanNotice({ teamId, onlyPaused = false }: { teamId: string; onlyPaused?: boolean }) {
  const { data: plan } = useTeamPlan(teamId)
  const notice = useNotice(plan)
  if (!plan || !notice || (onlyPaused && planState(plan) !== 'paused')) return null
  return (
    <Link to="/plano/$teamId" params={{ teamId }} className="flex items-center gap-3 rounded-xl border border-warn-line bg-warn-bg px-3.5 py-3 text-warn-ink hover:border-warn">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-snug">{notice.title}</span>
        {notice.text && <span className="mt-0.5 block text-[13px] leading-snug">{notice.text}</span>}
      </span>
      <IconChevron className="shrink-0" />
    </Link>
  )
}

/** In place of a form that a paused team can't use: marking a game, making a poll. */
export function UnlessPaused({ teamId, title, back, children }: { teamId: string; title: string; back: ReactNode; children: ReactNode }) {
  const { t } = useTranslation()
  const { data: plan } = useTeamPlan(teamId)
  if (!plan || planState(plan) !== 'paused') return children
  return (
    <DetailScreen header={<PageHeader title={title} back={back} />}>
      <Notice tone="warn">{t('errors.team_paused')}</Notice>
      <PlanNotice teamId={teamId} />
    </DetailScreen>
  )
}
