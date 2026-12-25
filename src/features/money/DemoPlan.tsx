import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { useAction, usePlan } from '@/data/queries'
import { euros, shortDate } from '@/lib/format'

/** Demo only, until paid teams exist (v2): the €10/month plan. */
export function DemoPlan() {
  const { t } = useTranslation()
  const { data: plan } = usePlan()
  const activate = useAction((api) => api.activatePlan())
  if (!plan) return null
  const split = t('plan.split', { count: plan.memberCount, each: euros(plan.perMemberCents) })
  if (!plan.isAdmin) return <section className="rounded-[14px] border border-line bg-surface p-3.5 text-[13px] leading-relaxed text-soft">{t('plan.member', { split })}</section>
  return (
    <Panel aria-labelledby="plano">
      <div className="flex items-center justify-between">
        <SectionLabel id="plano">{t('plan.title')}</SectionLabel>
        <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-bold text-accent">{t(plan.active ? 'plan.activeBadge' : 'plan.trial')}</span>
      </div>
      <div>
        <span className="font-display text-4xl font-bold leading-none">{t('plan.daysLeft', { count: plan.trialDaysLeft })}</span>
        <span className="text-sm text-muted"> {t('plan.ofDays')}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-accent" style={{ width: `${Math.round(((15 - plan.trialDaysLeft) / 15) * 100)}%` }} />
      </div>
      <div className="text-[13px] leading-relaxed text-soft">{t('plan.text', { split })}</div>
      <button
        type="button"
        disabled={plan.active}
        onClick={() => activate.mutate([])}
        className="h-[46px] rounded-[10px] border border-line bg-surface-2 text-sm font-semibold hover:border-muted disabled:opacity-70"
      >
        {plan.active ? t('plan.activated', { date: shortDate(plan.trialEndsAt).toLowerCase() }) : t('plan.activate')}
      </button>
      <div className="text-center text-[11px] text-muted">{t('plan.note')}</div>
    </Panel>
  )
}
