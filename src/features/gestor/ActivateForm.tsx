import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Panel, SectionTitle } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong } from '@/components/fields'
import { PrimaryButton, TextInput } from '@/components/ui'
import { activatePlan } from '@/data/liveManagers'
import type { ManagedTeamDetail } from '@/data/managers'
import { MAX_PACKS, newMonths, planCents } from '@/data/plan'
import { MonthsChoice, PacksChoice } from '@/features/plan/PayPlan'
import { planDay } from '@/features/plan/text'
import { euros, eurosText, parseEuros } from '@/lib/format'
import { refused, useGestorAction, type Outcome } from './hooks'

type What = 'months' | 'places' | 'free'
/** The most the database takes. */
const MAX_CENTS = 100_000

/** Months, extra places until the end of what the team has, or free for good. Starts with what the team asked for. */
export function ActivateForm({ team: { plan, request, launched }, onDone }: { team: ManagedTeamDetail; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  // One for this form, kept if it's sent again after losing the connection. The next form has another.
  const [id] = useState(() => crypto.randomUUID())
  const packsLeft = MAX_PACKS - plan.packsAhead
  const canPlaces = plan.packMonths !== null && packsLeft > 0
  // If the plan ended after they asked for more places, there's nothing left to add them to: months first.
  const [what, setWhat] = useState<What>(plan.free ? 'free' : request?.months === 0 && canPlaces ? 'places' : 'months')
  const [months, setMonths] = useState(request?.months || 1)
  const [packs, setPacks] = useState(request?.packs ?? Math.min(MAX_PACKS, plan.packs))
  const [amount, setAmount] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [badAmount, setBadAmount] = useState(false)
  const activate = useGestorAction(activatePlan)

  // Extra places alone are at least one pack, and no more than what's left.
  const chosenPacks = what === 'places' ? Math.min(packsLeft, Math.max(1, packs)) : packs
  const price = what === 'free' ? 0 : planCents(what === 'months' ? months : 0, chosenPacks, plan.packMonths ?? 0)
  const cents = amount === null ? price : parseEuros(amount)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const bad = cents === null || cents > MAX_CENTS
    setBadAmount(bad)
    if (bad) return focusWrong(event.currentTarget)
    activate.mutate(
      { id, teamId: plan.team.id, months: what === 'months' ? months : 0, packs: chosenPacks, free: what === 'free', cents, note, requestId: request?.id ?? null },
      {
        onSuccess: (result) => onDone({ text: t(result === 'already' ? 'gestor.already' : launched ? 'gestor.activated' : 'gestor.activatedOff') }),
        onError: (error) => refused(error) && onDone({ error }),
      },
    )
  }

  const period = newMonths(plan.lastDay, months)
  return (
    <Panel aria-labelledby="ativar">
      <SectionTitle id="ativar">{t(plan.free ? 'gestor.freeTitle' : 'gestor.activateTitle')}</SectionTitle>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        {!plan.free && (
          <Choice
            label={t('gestor.what')}
            value={what}
            onChange={setWhat}
            options={[{ value: 'months' as What, label: t('gestor.whatMonths') }, ...(canPlaces ? [{ value: 'places' as What, label: t('gestor.whatPlaces') }] : []), { value: 'free' as What, label: t('gestor.whatFree') }]}
          />
        )}
        {what === 'months' && <MonthsChoice months={months} onChange={setMonths} />}
        {what === 'places' ? (
          packsLeft > 1 && <PacksChoice label={t('plan.howMany')} packs={chosenPacks} onChange={setPacks} from={1} to={packsLeft} />
        ) : (
          <PacksChoice label={t(what === 'free' ? 'plan.morePlaces' : 'plan.extra')} packs={packs} onChange={setPacks} />
        )}
        <p role="status" className="m-0 text-sm font-semibold">
          {what === 'free'
            ? t('gestor.freeText')
            : !launched
              ? [t('gestor.waitText'), chosenPacks > 0 && t('gestor.placesNow')].filter(Boolean).join(' ')
              : what === 'places'
                ? t('gestor.until', { day: planDay(plan.lastDay!) })
                : t('plan.covers', { from: planDay(period.from), to: planDay(period.to) })}
        </p>
        {what !== 'free' && (
          <div className="flex flex-col gap-3">
            <Field label={t('gestor.received')} error={badAmount && t('gestor.badAmount')}>
              {(input) => (
                <span className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-normal text-muted">€</span>
                  <TextInput
                    inputMode="decimal"
                    autoComplete="off"
                    value={amount ?? eurosText(price)}
                    onChange={(e) => {
                      setAmount(e.target.value)
                      setBadAmount(false)
                    }}
                    className="pl-8"
                    {...input}
                  />
                </span>
              )}
            </Field>
            <p className="m-0 -mt-1 text-sm text-muted">{t('gestor.receivedText', { amount: euros(price) })}</p>
          </div>
        )}
        <Field label={t('gestor.note')}>{() => <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t('gestor.noteExample')} autoComplete="off" />}</Field>
        <ErrorNotice error={refused(activate.error) ? null : activate.error} />
        <PrimaryButton type="submit" disabled={activate.isPending}>
          {activate.isPending ? t('gestor.activating') : t(plan.free ? 'gestor.savePlaces' : 'gestor.activate')}
        </PrimaryButton>
      </form>
    </Panel>
  )
}
