import { Link, Navigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { AppFrame, BackIcon, backLinkClass, List, Loading, Notice, PageHeader, Panel, Section, SectionTitle } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong, labelClass } from '@/components/fields'
import { DangerButton, inputClass, PrimaryButton, quietLinkClass, SecondaryButton, TextInput, textLinkClass } from '@/components/ui'
import { activateTournament, dismissTournamentRequest, refundTournament, stopTournament } from '@/data/liveManagers'
import type { ManagedTournamentDetail, TournamentPayment } from '@/data/managers'
import { useReadAlerts } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { placesFrom, tournamentCents } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { dayText } from '@/features/tournament/text'
import { dateValue, euros, eurosText, parseEuros, relativeDay } from '@/lib/format'
import { refused, useGestorAction, useManagedTournament, type Outcome } from './hooks'
import { LogList } from './LogPage'

const MAX_CENTS = 100_000

/** One tournament in the record: who organises it, what it paid, publishing it and taking it off the air. */
export function ManagedTournamentPage({ id }: { id: string }) {
  const { t } = useTranslation()
  const query = useManagedTournament(id)
  const [outcome, setOutcome] = useState<Outcome>({})
  useReadAlerts({ tournament: id })
  const tournament = query.data
  function onDone(next: Outcome) {
    setOutcome(next)
    window.scrollTo({ top: 0 }) // where the message is
  }
  const back = (
    <Link to="/gestor/torneios" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  // The address isn't a tournament's.
  if (query.error instanceof RefusedError && query.error.code === 'tournament_not_found') return <Navigate to="/gestor/torneios" replace />
  return (
    <AppFrame>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:max-w-5xl lg:pt-4">
        <PageHeader title={tournament?.name ?? ''} back={back} />
        {!tournament ? (
          <main className="px-4">
            <Loading query={query} />
          </main>
        ) : (
          <main className="grid flex-1 content-start gap-4 px-4 pb-6 pt-1 lg:grid-cols-2 lg:items-start">
            <div className="flex min-w-0 flex-col gap-4 max-lg:contents">
              <About tournament={tournament} />
              {tournament.payments.length > 0 && <Payments payments={tournament.payments} onDone={onDone} />}
              <Section title={t('tournament.teams', { count: tournament.teamNames.length })} className="max-lg:order-1">
                <p className="m-0 break-words text-sm text-muted">{tournament.teamNames.join(', ') || t('tournament.step.noTeams')}</p>
              </Section>
              <Section title={t('gestor.log')} className="max-lg:order-1">
                <LogList entries={tournament.log} />
              </Section>
            </div>
            <div className="flex min-w-0 flex-col gap-4 max-lg:contents">
              {(outcome.text || outcome.error || tournament.request) && (
                <div className="flex flex-col gap-4 max-lg:order-first">
                  {outcome.text && <Notice>{outcome.text}</Notice>}
                  <ErrorNotice error={outcome.error ?? null} />
                  {tournament.request && <Asked tournament={tournament} />}
                </div>
              )}
              {/* A new form after each change, so nothing is activated twice by mistake. */}
              <Activate key={`${tournament.log[0]?.id} ${tournament.request?.id}`} tournament={tournament} onDone={onDone} />
              {(tournament.publishedAt || tournament.state === 'stopped') && tournament.state !== 'deleted' && <Stop key={tournament.log[0]?.id} tournament={tournament} onDone={onDone} />}
            </div>
          </main>
        )}
      </div>
    </AppFrame>
  )
}

function About({ tournament }: { tournament: ManagedTournamentDetail }) {
  const { t } = useTranslation()
  const { name, venue, address, startsOn, format, state, organiser, email, createdAt, lastDay, played, matches, winner, code, places } = tournament
  const warn = ['stopped', 'cancelled', 'deleted'].includes(state)
  const lines = [
    [t(`tournament.formats.${format}`), dayText(startsOn), [venue, address].filter(Boolean).join(', ')].join(' · '),
    matches > 0 && t('gestor.tournament.played', { played, matches }),
    places && lastDay && t('gestor.tournament.until', { places, day: planDay(lastDay) }),
    winner && t('gestor.tournament.winner', { team: winner }),
    t('gestor.tournament.created', { day: planDay(dateValue(createdAt)) }),
  ].filter(Boolean)
  return (
    <section>
      <h2 className={`m-0 font-display text-lg font-bold ${warn ? 'text-warn' : ''}`}>{t(`tournament.state.${state}`)}</h2>
      {lines.map((line) => (
        <p key={String(line)} className="m-0 mt-1 break-words text-sm text-muted">
          {line}
        </p>
      ))}
      <p className="m-0 mt-2 text-sm">
        {t('gestor.tournament.organiser')}: <strong>{organiser}</strong>
      </p>
      {email ? (
        <a href={`mailto:${email}?subject=${encodeURIComponent(t('gestor.tournament.subject', { name }))}`} className={`${textLinkClass} break-all`}>
          {t('gestor.writeTo', { email })}
        </a>
      ) : (
        <p className="m-0 mt-1 text-sm text-muted">{t('gestor.tournament.noAccount')}</p>
      )}
      {code && (
        <Link to="/torneio/$code" params={{ code }} className={`${textLinkClass} w-full`}>
          {t('tournament.seePage')}
        </Link>
      )}
    </section>
  )
}

function Asked({ tournament: { name, organiser, request, publishedAt, state, played } }: { tournament: ManagedTournamentDetail }) {
  const { t } = useTranslation()
  const dismiss = useGestorAction(dismissTournamentRequest)
  async function askToDismiss() {
    if (await ask(t('gestor.tournament.dismissConfirm', { name }), t('gestor.dismiss'), { danger: false })) dismiss.mutate(request!.id)
  }
  return (
    <Panel aria-labelledby="pedido" className="gap-2!">
      <div>
        <SectionTitle id="pedido">{t('gestor.asks', { what: t('gestor.upTo', { count: request!.places }), amount: euros(request!.cents) })}</SectionTitle>
        <p className="m-0 mt-0.5 text-sm text-muted">{t('gestor.askedOn', { name: organiser, when: relativeDay(request!.createdAt) })}</p>
      </div>
      {publishedAt && state !== 'stopped' && played > 0 && <p className="m-0 text-sm text-warn-ink">{t('gestor.tournament.tooLate')}</p>}
      <ErrorNotice error={dismiss.error} />
      <button type="button" disabled={dismiss.isPending} onClick={() => void askToDismiss()} className={`${quietLinkClass} -mb-2 self-start`}>
        {t('gestor.dismiss')}
      </button>
    </Panel>
  )
}

/** Publishing it, giving it more places, or putting it back with 6 new months after it was taken off the air. */
function Activate({ tournament, onDone }: { tournament: ManagedTournamentDetail; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  // One for this form, kept if it's sent again after losing the connection. The next form has another.
  const [id] = useState(() => crypto.randomUUID())
  const { state, places: paid, request, teams, played } = tournament
  const isNew = paid === null || state === 'stopped'
  const sizes = placesFrom(teams).filter((n) => paid === null || (state === 'stopped' ? n >= paid : n > paid))
  const [chosen, setChosen] = useState(request?.places ?? 0)
  // Teams may have been added since it was asked for.
  const places = sizes.includes(chosen) ? chosen : (sizes[0] ?? 0)
  const [amount, setAmount] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [bad, setBad] = useState(false)
  const activate = useGestorAction(activateTournament)
  // After the first result no team can come in, so more places would be of no use.
  if (['cancelled', 'ended', 'deleted'].includes(state) || sizes.length === 0 || (!isNew && played > 0)) return null
  const price = tournamentCents(places) - (isNew ? 0 : tournamentCents(paid!))
  const cents = amount === null ? price : parseEuros(amount)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const wrong = cents === null || cents > MAX_CENTS
    setBad(wrong)
    if (wrong) return focusWrong(event.currentTarget)
    activate.mutate(
      { id, tournamentId: tournament.id, places, cents, note, requestId: request?.id ?? null },
      { onSuccess: (result) => onDone({ text: t(result === 'already' ? 'gestor.already' : 'gestor.tournament.done') }), onError: (error) => refused(error) && onDone({ error }) },
    )
  }

  return (
    <Panel aria-labelledby="publicar">
      <SectionTitle id="publicar">{t(isNew ? 'gestor.tournament.publishTitle' : 'gestor.tournament.moreTitle')}</SectionTitle>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <label className={labelClass}>
          {t('gestor.tournament.size')}
          <select
            value={places}
            onChange={(e) => {
              setChosen(Number(e.target.value))
              setAmount(null)
            }}
            className={inputClass}
          >
            {sizes.map((n) => (
              <option key={n} value={n}>
                {t('tournament.upTo', { count: n })}
              </option>
            ))}
          </select>
        </label>
        <p className="m-0 text-sm font-semibold">{t(isNew ? 'gestor.tournament.sixMonths' : 'gestor.tournament.sameDays')}</p>
        <Field label={t('gestor.received')} error={bad && t('gestor.badAmount')}>
          {(input) => (
            <span className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-normal text-muted">€</span>
              <TextInput
                inputMode="decimal"
                autoComplete="off"
                value={amount ?? eurosText(price)}
                onChange={(e) => {
                  setAmount(e.target.value)
                  setBad(false)
                }}
                className="pl-8"
                {...input}
              />
            </span>
          )}
        </Field>
        <p className="m-0 -mt-1 text-sm text-muted">{t('gestor.receivedText', { amount: euros(price) })}</p>
        <Field label={t('gestor.note')}>{() => <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t('gestor.noteExample')} autoComplete="off" />}</Field>
        <ErrorNotice error={refused(activate.error) ? null : activate.error} />
        <PrimaryButton type="submit" disabled={activate.isPending}>
          {activate.isPending ? t('gestor.activating') : t(isNew ? 'gestor.tournament.publish' : 'gestor.tournament.more')}
        </PrimaryButton>
      </form>
    </Panel>
  )
}

/** Off the air: the page and the invites close, and nothing can be written. Or back on, as it was. */
function Stop({ tournament, onDone }: { tournament: ManagedTournamentDetail; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const stopped = tournament.state === 'stopped'
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const stop = useGestorAction((text: string) => stopTournament(tournament.id, !stopped, text))
  const label = t(stopped ? 'gestor.tournament.resume' : 'gestor.tournament.stop')
  if (!open) {
    const Button = stopped ? SecondaryButton : DangerButton
    return (
      <Button type="button" onClick={() => setOpen(true)}>
        {label}
      </Button>
    )
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    stop.mutate(note, { onSuccess: () => onDone({ text: t('gestor.activatedOff') }), onError: (error) => refused(error) && onDone({ error }) })
  }
  const Submit = stopped ? SecondaryButton : DangerButton
  return (
    <Panel aria-labelledby="parar">
      <SectionTitle id="parar">{label}</SectionTitle>
      <p className="m-0 text-sm text-muted">{t(stopped ? 'gestor.tournament.resumeText' : 'gestor.tournament.stopText')}</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label={t('gestor.note')}>{() => <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />}</Field>
        <ErrorNotice error={refused(stop.error) ? null : stop.error} />
        <div className="flex gap-2">
          <SecondaryButton type="button" onClick={() => setOpen(false)}>
            {t('gestor.cancel')}
          </SecondaryButton>
          <Submit type="submit" disabled={stop.isPending}>
            {label}
          </Submit>
        </div>
      </form>
    </Panel>
  )
}

function Payments({ payments, onDone }: { payments: TournamentPayment[]; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [refunding, setRefunding] = useState<string | null>(null)
  return (
    <Section title={t('gestor.tournament.payments')} className="max-lg:order-1">
      <List as="ul">
        {payments.map((p) => (
          <li key={p.id} className="px-3.5 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-semibold">{t('tournament.upTo', { count: p.places })}</div>
                <div className="mt-0.5 break-words text-sm text-muted">{t('gestor.byHand', { day: planDay(dateValue(p.paidAt)), name: p.payer })}</div>
                {p.refundedAt && <div className="mt-0.5 text-sm font-semibold text-warn">{p.refundedCents ? t('gestor.moneyBack', { amount: euros(p.refundedCents) }) : t('gestor.logUndone')}</div>}
              </div>
              <span className="shrink-0 text-base font-semibold">{p.cents === 0 ? t('plan.offer') : euros(p.cents)}</span>
            </div>
            {!p.refundedAt &&
              (refunding === p.id ? (
                <Refund payment={p} onCancel={() => setRefunding(null)} onDone={onDone} />
              ) : (
                <button type="button" onClick={() => setRefunding(p.id)} className={`${textLinkClass} -mb-2`}>
                  {t('gestor.refund')}
                </button>
              ))}
          </li>
        ))}
      </List>
    </Section>
  )
}

/** Money given back. It only writes it down: taking the tournament off the air is a separate button. */
function Refund({ payment, onCancel, onDone }: { payment: TournamentPayment; onCancel: () => void; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [amount, setAmount] = useState(eurosText(payment.cents))
  const [note, setNote] = useState('')
  const [bad, setBad] = useState(false)
  const refund = useGestorAction((cents: number) => refundTournament(payment.id, cents, note))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cents = parseEuros(amount)
    const wrong = cents === null || cents > payment.cents || (cents === 0 && payment.cents > 0)
    setBad(wrong)
    if (wrong) focusWrong(event.currentTarget)
    else refund.mutate(cents, { onSuccess: () => onDone({ text: t('gestor.activatedOff') }), onError: (error) => refused(error) && onDone({ error }) })
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-3 border-t border-line pt-3">
      <p className="m-0 text-sm text-muted">{t('gestor.tournament.refundText')}</p>
      <Field label={t('gestor.refundAmount')} error={bad && t('gestor.refundBad', { amount: euros(payment.cents) })}>
        {(input) => <TextInput inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" {...input} />}
      </Field>
      <Field label={t('gestor.note')}>{() => <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />}</Field>
      <ErrorNotice error={refused(refund.error) ? null : refund.error} />
      <div className="flex gap-2">
        <SecondaryButton type="button" onClick={onCancel}>
          {t('gestor.cancel')}
        </SecondaryButton>
        <SecondaryButton type="submit" disabled={refund.isPending}>
          {t('gestor.refundSave')}
        </SecondaryButton>
      </div>
    </form>
  )
}
