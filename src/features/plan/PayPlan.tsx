import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconMinus, IconPlus } from '@/components/icons'
import { ErrorText, PrimaryButton } from '@/components/ui'
import { MAX_MONTHS, MAX_PACKS, newMonths, PACK_CENTS, PLACES_PER_PACK, planCents, type PlanInput, type TeamPlanVM } from '@/data/plan'
import { usePlanAction } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { euros } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { planDay, planText } from './text'

const USUAL = [1, 3, 6]

/** The admin pays for months, with or without extra places. */
export function PayMonths({ plan }: { plan: TeamPlanVM }) {
  const { t } = useTranslation()
  const [months, setMonths] = useState(1)
  const [other, setOther] = useState(false)
  // Someone with extra places probably wants to keep them.
  const [packs, setPacks] = useState(Math.min(MAX_PACKS, plan.packs))
  const { from, to } = newMonths(plan.lastDay, months)
  const step = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface-2 hover:border-muted disabled:opacity-40'
  return (
    <Panel aria-labelledby="pagar">
      <SectionLabel id="pagar">{t('plan.payTitle')}</SectionLabel>
      <Choice
        label={t('plan.howLong')}
        value={other ? 0 : months}
        onChange={(n) => {
          setOther(n === 0)
          if (n > 0) setMonths(n)
          else setMonths(12)
        }}
        options={[...USUAL.map((n) => ({ value: n, label: t('plan.months', { count: n }) })), { value: 0, label: t('plan.other') }]}
      />
      {other && (
        <div role="group" aria-label={t('plan.otherMonths')} className="flex items-center gap-2">
          <button type="button" aria-label={t('plan.less')} disabled={months <= 1} onClick={() => setMonths(months - 1)} className={step}>
            <IconMinus />
          </button>
          <span className="flex-1 text-center font-display text-2xl font-bold" aria-live="polite">
            {t('plan.months', { count: months })}
          </span>
          <button type="button" aria-label={t('plan.more')} disabled={months >= MAX_MONTHS} onClick={() => setMonths(months + 1)} className={step}>
            <IconPlus />
          </button>
        </div>
      )}
      <Choice
        label={t('plan.extra')}
        value={packs}
        onChange={setPacks}
        options={Array.from({ length: MAX_PACKS + 1 }, (_, n) => ({ value: n, label: n === 0 ? t('plan.none') : `+${n * PLACES_PER_PACK}` }))}
      />
      <Pay teamId={plan.team.id} months={months} packs={packs} cents={planCents(months, packs)}>
        <div>{packs > 0 ? t('plan.priceExtra', { amount: euros(packs * PACK_CENTS) }) : t('plan.price')}</div>
        <div className="font-semibold text-ink">{t('plan.covers', { from: planDay(from), to: planDay(to) })}</div>
      </Pay>
    </Panel>
  )
}

/** More places until the end of what's already paid. */
export function PayPlaces({ plan }: { plan: TeamPlanVM & { packMonths: number; lastDay: string } }) {
  const { t } = useTranslation()
  const [packs, setPacks] = useState(1)
  const left = MAX_PACKS - plan.packsAhead
  return (
    <Panel aria-labelledby="lugares">
      <SectionLabel id="lugares">{t('plan.morePlaces')}</SectionLabel>
      {left > 1 && <Choice label={t('plan.morePlaces')} value={packs} onChange={setPacks} options={Array.from({ length: left }, (_, i) => ({ value: i + 1, label: `+${(i + 1) * PLACES_PER_PACK}` }))} />}
      <Pay teamId={plan.team.id} months={0} packs={packs} cents={planCents(0, packs, plan.packMonths)}>
        {t('plan.morePlacesText', { day: planDay(plan.lastDay), months: t('plan.months', { count: plan.packMonths }) })}
      </Pay>
    </Panel>
  )
}

/** The total, the box to tick and the button that opens Stripe's page. Nothing counts as paid until Stripe says so. */
function Pay({ teamId, months, packs, cents, children }: { teamId: string; months: number; packs: number; cents: number; children: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  const start = usePlanAction((api, input: PlanInput) => api.startPayment(teamId, input))
  const [consent, setConsent] = useState(false)
  const [missing, setMissing] = useState(false)
  // Until the browser has left for the payment page.
  const [leaving, setLeaving] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    setMissing(!consent)
    if (!consent) return
    start.mutate([{ months, packs, consent }], {
      onSuccess: (next) => {
        if ('paid' in next) return void navigate({ to: '/plano/$teamId', params: { teamId }, search: { pagamento: next.paid }, replace: true })
        setLeaving(true)
        // Coming back with the browser's arrow brings this screen as it was.
        window.addEventListener('pageshow', () => setLeaving(false), { once: true })
        window.location.assign(next.page)
      },
    })
  }

  const busy = start.isPending || leaving
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 border-t border-line pt-3">
      <div role="status" className="flex items-end justify-between gap-3">
        <div className="min-w-0 text-[13px] leading-snug text-soft">
          {children}
          <span className="sr-only">{planText(t, { months, packs })}</span>
        </div>
        <span className="font-display text-[40px] font-bold leading-none">{euros(cents)}</span>
      </div>
      <label className="flex cursor-pointer items-start gap-3 py-1 text-sm leading-snug">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked)
            setMissing(false)
          }}
          className="mt-px h-5 w-5 shrink-0 accent-[#C8F03C]"
        />
        {t('plan.consent')}
      </label>
      {missing ? <ErrorText>{t('plan.consentMissing')}</ErrorText> : <ErrorNotice error={start.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <PrimaryButton type="submit" disabled={!online || busy}>
        {busy ? t('plan.opening') : t('plan.payAmount', { amount: euros(cents) })}
      </PrimaryButton>
      <p className="m-0 text-center text-xs leading-relaxed text-muted">{t(IS_DEMO ? 'plan.payNoteDemo' : 'plan.payNote')}</p>
    </form>
  )
}
