import { Link, Navigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AppFrame, BackIcon, backLinkClass, LoadingScreen, Notice, PageHeader, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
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
          <LoadingScreen query={query} />
        ) : (
          <main className="grid flex-1 content-start gap-3.5 px-4 pb-6 pt-1 lg:grid-cols-2 lg:items-start">
            <div className="flex min-w-0 flex-col gap-3.5 max-lg:contents">
              <About tournament={tournament} />
              {tournament.payments.length > 0 && <Payments payments={tournament.payments} onDone={onDone} />}
              <Panel aria-labelledby="equipas" className="max-lg:order-1">
                <SectionLabel id="equipas">{t('tournament.teams', { count: tournament.teamNames.length })}</SectionLabel>
                <p className="m-0 break-words text-sm leading-relaxed text-soft">{tournament.teamNames.join(', ') || t('tournament.step.noTeams')}</p>
              </Panel>
              <Panel aria-labelledby="registo" className="!gap-0 max-lg:order-1">
                <SectionLabel id="registo" className="pb-1">
                  {t('gestor.log')}
                </SectionLabel>
                <LogList entries={tournament.log} />
              </Panel>
            </div>
            <div className="flex min-w-0 flex-col gap-3.5 max-lg:contents">
              {(outcome.text || outcome.error || tournament.request) && (
                <div className="flex flex-col gap-3.5 max-lg:order-first">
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
      <h2 className={`m-0 font-display text-[34px] font-bold leading-none ${warn ? 'text-warn' : ''}`}>{t(`tournament.state.${state}`)}</h2>
      {lines.map((line) => (
        <p key={String(line)} className="m-0 mt-1.5 break-words text-sm text-soft">
          {line}
        </p>
      ))}
      <p className="m-0 mt-2 text-sm">
        {t('gestor.tournament.organiser')}: <strong>{organiser}</strong>
      </p>
      {email ? (
        <a href={`mailto:${email}?subject=${encodeURIComponent(t('gestor.tournament.subject', { name }))}`} className="flex min-h-11 items-center break-all text-sm font-semibold text-accent hover:text-accent-hover">
          {t('gestor.writeTo', { email })}
        </a>
      ) : (
        <p className="m-0 mt-1 text-sm text-muted">{t('gestor.tournament.noAccount')}</p>
      )}
      {code && (
        <Link to="/torneio/$code" params={{ code }} className="flex min-h-11 items-center text-sm font-semibold text-accent hover:text-accent-hover">
          {t('tournament.seePage')}
        </Link>
      )}
    </section>
  )
}

function Asked({ tournament: { name, organiser, request, publishedAt, state, played } }: { tournament: ManagedTournamentDetail }) {
  const { t } = useTranslation()
  const dismiss = useGestorAction(dismissTournamentRequest)
  return (
    <section aria-labelledby="pedido" className="flex flex-col gap-2 rounded-[14px] border border-accent bg-surface p-3.5">
      <div>
        <h2 id="pedido" className="m-0 text-base font-bold">
          {t('gestor.asks', { what: t('gestor.upTo', { count: request!.places }), amount: euros(request!.cents) })}
        </h2>
        <p className="m-0 mt-0.5 text-xs text-muted">{t('gestor.askedOn', { name: organiser, when: relativeDay(request!.createdAt) })}</p>
      </div>
      {publishedAt && state !== 'stopped' && played > 0 && <p className="m-0 text-sm text-warn-ink">{t('gestor.tournament.tooLate')}</p>}
      <ErrorNotice error={dismiss.error} />
      <button type="button" disabled={dismiss.isPending} onClick={() => window.confirm(t('gestor.tournament.dismissConfirm', { name })) && dismiss.mutate(request!.id)} className="h-11 self-start text-[13px] font-semibold text-muted hover:text-ink disabled:opacity-50">
        {t('gestor.dismiss')}
      </button>
    </section>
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

  function submit(event: FormEvent) {
    event.preventDefault()
    const wrong = cents === null || cents > MAX_CENTS
    setBad(wrong)
    if (wrong) return
    activate.mutate(
      { id, tournamentId: tournament.id, places, cents, note, requestId: request?.id ?? null },
      { onSuccess: (result) => onDone({ text: t(result === 'already' ? 'gestor.already' : 'gestor.tournament.done') }), onError: (error) => refused(error) && onDone({ error }) },
    )
  }

  return (
    <Panel aria-labelledby="publicar">
      <SectionLabel id="publicar">{t(isNew ? 'gestor.tournament.publishTitle' : 'gestor.tournament.moreTitle')}</SectionLabel>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
          {t('gestor.tournament.size')}
          <select
            value={places}
            onChange={(e) => {
              setChosen(Number(e.target.value))
              setAmount(null)
            }}
            className="h-12 w-full rounded-xl border border-line bg-bg px-4 text-base text-ink outline-none focus:border-accent"
          >
            {sizes.map((n) => (
              <option key={n} value={n}>
                {t('tournament.upTo', { count: n })}
              </option>
            ))}
          </select>
        </label>
        <p className="m-0 text-sm font-semibold">{t(isNew ? 'gestor.tournament.sixMonths' : 'gestor.tournament.sameDays')}</p>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
          {t('gestor.received')}
          <span className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-muted">€</span>
            <TextInput
              inputMode="decimal"
              autoComplete="off"
              value={amount ?? eurosText(price)}
              onChange={(e) => {
                setAmount(e.target.value)
                setBad(false)
              }}
              className="pl-8"
            />
          </span>
          <span className="text-xs font-normal text-muted">{t('gestor.receivedText', { amount: euros(price) })}</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
          {t('gestor.note')}
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t('gestor.noteExample')} autoComplete="off" />
        </label>
        {bad ? <ErrorText>{t('gestor.badAmount')}</ErrorText> : <ErrorNotice error={refused(activate.error) ? null : activate.error} />}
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
    return (
      <SecondaryButton type="button" onClick={() => setOpen(true)} className={stopped ? '' : '!text-danger'}>
        {label}
      </SecondaryButton>
    )
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    stop.mutate(note, { onSuccess: () => onDone({ text: t('gestor.activatedOff') }), onError: (error) => refused(error) && onDone({ error }) })
  }
  return (
    <Panel aria-labelledby="parar">
      <SectionLabel id="parar">{label}</SectionLabel>
      <p className="m-0 text-sm leading-relaxed text-soft">{t(stopped ? 'gestor.tournament.resumeText' : 'gestor.tournament.stopText')}</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
          {t('gestor.note')}
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />
        </label>
        <ErrorNotice error={refused(stop.error) ? null : stop.error} />
        <div className="flex gap-2">
          <SecondaryButton type="button" onClick={() => setOpen(false)}>
            {t('gestor.cancel')}
          </SecondaryButton>
          <SecondaryButton type="submit" disabled={stop.isPending} className={stopped ? '' : '!border-danger !text-danger'}>
            {label}
          </SecondaryButton>
        </div>
      </form>
    </Panel>
  )
}

function Payments({ payments, onDone }: { payments: TournamentPayment[]; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [refunding, setRefunding] = useState<string | null>(null)
  return (
    <Panel aria-labelledby="pagamentos" className="!gap-0 max-lg:order-1">
      <SectionLabel id="pagamentos" className="pb-1.5">
        {t('gestor.tournament.payments')}
      </SectionLabel>
      <ul className="m-0 flex list-none flex-col p-0">
        {payments.map((p) => (
          <li key={p.id} className="border-t border-line py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{t('tournament.upTo', { count: p.places })}</div>
                <div className="mt-0.5 break-words text-xs text-muted">{t('gestor.byHand', { day: planDay(dateValue(p.paidAt)), name: p.payer })}</div>
                {p.refundedAt && <div className="mt-0.5 text-xs text-warn-ink">{p.refundedCents ? t('gestor.moneyBack', { amount: euros(p.refundedCents) }) : t('gestor.logUndone')}</div>}
              </div>
              <span className="shrink-0 text-sm font-semibold">{p.cents === 0 ? t('plan.offer') : euros(p.cents)}</span>
            </div>
            {!p.refundedAt &&
              (refunding === p.id ? (
                <Refund payment={p} onCancel={() => setRefunding(null)} onDone={onDone} />
              ) : (
                <button type="button" onClick={() => setRefunding(p.id)} className="inline-flex h-11 items-center self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
                  {t('gestor.refund')}
                </button>
              ))}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** Money given back. It only writes it down: taking the tournament off the air is a separate button. */
function Refund({ payment, onCancel, onDone }: { payment: TournamentPayment; onCancel: () => void; onDone: (outcome: Outcome) => void }) {
  const { t } = useTranslation()
  const [amount, setAmount] = useState(eurosText(payment.cents))
  const [note, setNote] = useState('')
  const [bad, setBad] = useState(false)
  const refund = useGestorAction((cents: number) => refundTournament(payment.id, cents, note))
  function submit(event: FormEvent) {
    event.preventDefault()
    const cents = parseEuros(amount)
    const wrong = cents === null || cents > payment.cents || (cents === 0 && payment.cents > 0)
    setBad(wrong)
    if (!wrong) refund.mutate(cents, { onSuccess: () => onDone({ text: t('gestor.activatedOff') }), onError: (error) => refused(error) && onDone({ error }) })
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-3 rounded-xl bg-surface-2 p-3">
      <p className="m-0 text-[13px] leading-snug text-soft">{t('gestor.tournament.refundText')}</p>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
        {t('gestor.refundAmount')}
        <TextInput inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
        {t('gestor.note')}
        <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />
      </label>
      {bad ? <ErrorText>{t('gestor.refundBad', { amount: euros(payment.cents) })}</ErrorText> : <ErrorNotice error={refused(refund.error) ? null : refund.error} />}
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
