import { useTranslation } from 'react-i18next'
import { LoadingScreen, Notice, Panel, SectionLabel, TabScreen } from '@/components/bits'
import { IconCheck } from '@/components/icons'
import { useAction, useMoney } from '@/data/queries'
import { euros, shortDate } from '@/lib/format'

/** The admin's view (plan, who paid the pitch) or a member's view (what they owe). Money never moves through the app. */
export function MoneyPage() {
  const { t } = useTranslation()
  const money = useMoney()
  const setShare = useAction((api, id: string, status: 'owed' | 'claimed_paid' | 'confirmed') => api.setShare(id, status))
  const register = useAction((api, eventId: string) => api.registerPitch(eventId))
  const activate = useAction((api) => api.activatePlan())

  if (!money.data) return <LoadingScreen failed={money.isError} />
  const m = money.data

  const header = (
    <header className="flex items-center justify-between px-4 pb-2.5 pt-4">
      <h1 className="m-0 font-display text-[28px] font-bold leading-none">{t('nav.money')}</h1>
      <span className="text-xs font-semibold text-muted">
        {m.team.name} · {t(m.kind === 'admin' ? 'money.viewAdmin' : 'money.viewMember')}
      </span>
    </header>
  )

  const planText = t('money.planSplit', { count: m.plan.memberCount, each: euros(m.plan.perMemberCents) })

  if (m.kind === 'member') {
    return (
      <TabScreen header={header}>
        <Panel aria-labelledby="deves">
          <SectionLabel id="deves">{t('money.youOwe', { name: m.adminName })}</SectionLabel>
          <div className={`font-display text-[40px] font-bold leading-none ${m.owedCents ? 'text-warn' : 'text-accent'}`}>{euros(m.owedCents)}</div>
          {m.debts.length === 0 && <p className="m-0 text-sm text-muted">{t('money.nothingYet')}</p>}
          {m.debts.map((d) => (
            <div key={d.shareId} className="flex items-center gap-2.5 border-t border-line py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">{d.label}</div>
                <div className="mt-0.5 text-xs text-muted">{d.detail}</div>
              </div>
              {d.status === 'confirmed' ? (
                <span className="text-xs font-bold text-accent">{t('money.paid')}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShare.mutate([d.shareId, d.status === 'owed' ? 'claimed_paid' : 'owed'])}
                  className={`h-[38px] rounded-[10px] border px-3 text-xs font-bold ${d.status === 'owed' ? 'border-accent bg-accent text-bg' : 'border-warn-line bg-transparent text-warn'}`}
                >
                  {d.status === 'owed' ? t('money.claim') : t('money.waiting')}
                </button>
              )}
            </div>
          ))}
          <div className="text-xs leading-relaxed text-muted">{t('money.payNote', { name: m.adminName })}</div>
        </Panel>
        <section className="rounded-[14px] border border-line bg-surface p-3.5 text-[13px] leading-relaxed text-soft">{t('money.planMember', { split: planText })}</section>
      </TabScreen>
    )
  }

  const trialPct = Math.round(((15 - m.plan.trialDaysLeft) / 15) * 100)
  return (
    <TabScreen header={header}>
      <Panel aria-labelledby="plano">
        <div className="flex items-center justify-between">
          <SectionLabel id="plano">{t('money.plan')}</SectionLabel>
          <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-bold text-accent">{m.plan.active ? t('money.planActiveBadge') : t('money.trial')}</span>
        </div>
        <div>
          <span className="font-display text-4xl font-bold leading-none">{t('money.daysLeft', { count: m.plan.trialDaysLeft })}</span>
          <span className="text-sm text-muted"> {t('money.ofDays')}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-accent" style={{ width: `${trialPct}%` }} />
        </div>
        <div className="text-[13px] leading-relaxed text-soft">{t('money.planText', { split: planText })}</div>
        <button
          type="button"
          disabled={m.plan.active}
          onClick={() => activate.mutate([])}
          className="h-[46px] rounded-[10px] bg-accent text-sm font-bold text-bg hover:bg-accent-hover disabled:opacity-70"
        >
          {m.plan.active ? t('money.activated', { date: shortDate(m.plan.trialEndsAt).toLowerCase() }) : t('money.activate')}
        </button>
        <div className="text-center text-[11px] text-muted">{t('money.planNote')}</div>
      </Panel>

      {m.canRegister && (
        <Panel>
          <SectionLabel>{t('money.registerTitle')}</SectionLabel>
          <div className="text-[13px] leading-snug text-soft">
            {m.canRegister.going > 0
              ? t('money.registerHint', { total: euros(m.canRegister.totalCents), count: m.canRegister.going, date: m.canRegister.label.toLowerCase() })
              : t('money.registerNone')}
          </div>
          <button
            type="button"
            disabled={m.canRegister.going === 0}
            onClick={() => register.mutate([m.canRegister!.eventId])}
            className="h-[46px] rounded-[10px] border border-line bg-surface-2 text-sm font-semibold hover:border-muted disabled:opacity-50"
          >
            {t('money.register', { date: m.canRegister.label.toLowerCase(), total: euros(m.canRegister.totalCents) })}
          </button>
        </Panel>
      )}

      {m.expenses.map((x, i) => {
        const owing = x.payers.filter((p) => p.status !== 'confirmed').length
        if (i > 0 && owing === 0) {
          return (
            <div key={x.id} className="flex items-center justify-between rounded-xl border border-line bg-surface px-3.5 py-3 text-[13px]">
              <span>
                {x.label} · {euros(x.totalCents)}
              </span>
              <span className="font-semibold text-accent">{t('money.allPaid')}</span>
            </div>
          )
        }
        return (
          <Panel key={x.id}>
            <div className="flex items-center justify-between">
              <SectionLabel>{x.label}</SectionLabel>
              <span className={`text-xs font-bold ${owing ? 'text-warn' : 'text-accent'}`}>{owing ? t('money.owedCount', { count: owing }) : t('money.allPaid')}</span>
            </div>
            <div className="text-sm text-soft">{t('money.paidSummary', { total: euros(x.totalCents), players: x.players, each: euros(x.perPlayerCents) })}</div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-[30px] font-bold leading-none">{x.paidCount}</span>
              <span className="text-sm text-muted">{t('money.paidOf', { count: x.payers.length })}</span>
            </div>
            <div className="text-xs text-muted">{t('money.tapHint')}</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {x.payers.map((p) => {
                const paid = p.status === 'confirmed'
                return (
                  <button
                    key={p.shareId}
                    type="button"
                    aria-pressed={paid}
                    onClick={() => setShare.mutate([p.shareId, paid ? 'owed' : 'confirmed'])}
                    className={`flex h-11 items-center gap-1.5 rounded-[10px] border bg-surface-2 px-2 text-left text-[13px] font-semibold ${paid ? 'border-line' : 'border-warn-line'}`}
                  >
                    <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${paid ? 'border-accent bg-accent text-bg' : 'border-muted'}`}>
                      {paid && <IconCheck />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <span className={`text-[11px] ${paid ? 'text-muted' : 'text-warn'}`}>
                      {paid ? t('money.paid') : p.status === 'claimed_paid' ? t('money.claimed') : euros(x.perPlayerCents)}
                    </span>
                  </button>
                )
              })}
            </div>
          </Panel>
        )
      })}
      {m.expenses.length === 0 && <Notice tone="warn">{t('money.noExpenses')}</Notice>}
    </TabScreen>
  )
}
