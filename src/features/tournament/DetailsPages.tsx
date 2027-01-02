import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { BackIcon, backLinkClass, DetailScreen, Notice, PageHeader } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong, useField, useFormError } from '@/components/fields'
import { DangerButton, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { cancelTournament, createTournament, deleteTournament, updateTournament } from '@/data/liveTournaments'
import { FORMATS, hasBegun, isOpenTournament, type MyTournamentVM, type TournamentDetails, type TournamentFormat } from '@/data/tournaments'
import { addDays } from '@/data/plan'
import { dateValue } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useMyTournaments, useTournamentAction } from './hooks'
import { NeedsOnline, OwnerScreen, Tick } from './OwnerScreen'

/** "Todos contra todos", "Eliminatórias" or "Grupos", with what the chosen one means. */
export function FormatChoice({ value, onChange }: { value: TournamentFormat; onChange: (format: TournamentFormat) => void }) {
  const { t } = useTranslation()
  return (
    <div>
      <Choice label={t('tournament.format')} value={value} onChange={onChange} options={FORMATS.map((f) => ({ value: f, label: t(`tournament.formatShort.${f}`) }))} />
      <p className="m-0 mt-2 text-sm text-muted">{t(`tournament.formatText.${value}`)}</p>
    </div>
  )
}

/** The name, the place and the first day. */
function DetailsForm({ start, fixedDay = false, busy, error, button, onSubmit, children }: { start: TournamentDetails; fixedDay?: boolean; busy: boolean; error: Error | null; button: string; onSubmit: (details: TournamentDetails) => boolean | void; children?: ReactNode }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [details, setDetails] = useState(start)
  const wrong = useFormError<'name' | 'venue' | 'day'>()
  const today = dateValue(new Date())
  const set = (change: Partial<TournamentDetails>) => setDetails({ ...details, ...change })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (details.name.trim().length < 3) return wrong.refuse(form, 'name', t('tournament.errorName'))
    if (details.venue.trim().length < 2) return wrong.refuse(form, 'venue', t('gameForm.errorVenue'))
    if (!details.startsOn) return wrong.refuse(form, 'day', t('tournament.errorDay'))
    wrong.clear()
    // Something further down may still be missing.
    focusWrong(form)
    onSubmit(details)
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('tournament.name')} error={wrong.of('name')}>
        {(input) => <TextInput value={details.name} onChange={(e) => set({ name: e.target.value })} placeholder={t('tournament.nameExample')} maxLength={60} autoComplete="off" {...input} />}
      </Field>
      <Field label={t('tournament.venue')} error={wrong.of('venue')}>
        {(input) => <TextInput value={details.venue} onChange={(e) => set({ venue: e.target.value })} placeholder={t('tournament.venueExample')} maxLength={80} autoComplete="off" {...input} />}
      </Field>
      <Field label={t('gameForm.address')}>{() => <TextInput value={details.address} onChange={(e) => set({ address: e.target.value })} placeholder={t('gameForm.addressPlaceholder')} maxLength={120} autoComplete="off" />}</Field>
      <div className="flex flex-col gap-2">
        <Field label={t('tournament.firstDay')} error={wrong.of('day')}>
          {(input) => <TextInput type="date" value={details.startsOn} disabled={fixedDay} min={start.startsOn && start.startsOn < today ? start.startsOn : today} max={addDays(today, 366)} onChange={(e) => set({ startsOn: e.target.value })} className="[color-scheme:dark] disabled:opacity-60" {...input} />}
        </Field>
        {fixedDay && <p className="m-0 text-sm text-muted">{t('tournament.dayFixed')}</p>}
      </div>
      {children}
      <ErrorNotice error={error} />
      <NeedsOnline />
      <PrimaryButton type="submit" disabled={busy || !online}>
        {button}
      </PrimaryButton>
    </form>
  )
}

/** A new tournament. Everything here can change later. Whoever creates it doesn't need a team. */
export function NewTournamentPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [format, setFormat] = useState<TournamentFormat>('groups')
  const [adult, setAdult] = useState(false)
  const [missing, setMissing] = useState(false)
  // Whether some players are under 18. Never guessed: it decides if everyone sees the names of who scores.
  const [minors, setMinors] = useState<'no' | 'yes' | 'unsure' | null>(null)
  const [minorsMissing, setMinorsMissing] = useState(false)
  // Whether it's on everyone's list. Until they touch it, it follows the answer above: the list says where and when people play.
  const [chosen, setListed] = useState<boolean | null>(null)
  const listed = chosen ?? minors === 'no'
  const create = useTournamentAction(createTournament)
  const minorsField = useField(minorsMissing && t('tournament.minorsMissing'))
  const adultField = useField(missing && t('tournament.adultMissing'))
  // Asked once: the database remembers it from the first one.
  const saidSo = !!useMyTournaments().data?.some((x) => x.mine)
  const back = (
    <Link to="/torneios" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  return (
    <DetailScreen header={<PageHeader title={t('tournament.create')} back={back} />}>
      <p className="m-0 -mt-3 text-base text-muted">{t('tournament.newText')}</p>
      <DetailsForm
        start={{ name: '', venue: '', address: '', startsOn: '' }}
        busy={create.isPending}
        error={create.error}
        button={t('tournament.create')}
        onSubmit={(details) => {
          setMissing(!saidSo && !adult)
          setMinorsMissing(!minors)
          if ((!saidSo && !adult) || !minors) return
          create.mutate({ ...details, format, adult, showScorers: minors === 'no', listed }, { onSuccess: (id) => void navigate({ to: '/torneios/$id', params: { id }, replace: true }) })
        }}
      >
        <FormatChoice value={format} onChange={setFormat} />
        <div tabIndex={-1} className="outline-none" {...minorsField.input}>
          <Choice
            label={t('tournament.minors')}
            value={minors}
            onChange={(value) => {
              setMinors(value)
              setMinorsMissing(false)
            }}
            options={[
              { value: 'no', label: t('tournament.minorsNo') },
              { value: 'yes', label: t('tournament.minorsYes') },
              { value: 'unsure', label: t('tournament.minorsUnsure') },
            ]}
          />
          <p className="m-0 mt-2 text-sm text-muted">{t('tournament.minorsText')}</p>
          {minorsField.error && <div className="mt-2">{minorsField.error}</div>}
        </div>
        <Tick checked={listed} onChange={setListed}>
          {t('tournament.list.show')}
          <span className="mt-0.5 block text-sm text-muted">
            {t('tournament.list.showText')} {t('tournament.list.showMinors')}
          </span>
        </Tick>
        {!saidSo && (
          <div>
            <Tick
              checked={adult}
              input={adultField.input}
              onChange={(on) => {
                setAdult(on)
                setMissing(false)
              }}
            >
              {t('tournament.adult')}
            </Tick>
            {adultField.error}
          </div>
        )}
      </DetailsForm>
    </DetailScreen>
  )
}

/** The details, and the way out: delete it before it's published, cancel it after. */
export function EditTournamentPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.edit')}>
      {(tournament) => <Edit tournament={tournament} />}
    </OwnerScreen>
  )
}

function Edit({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const { id, name, venue, address, startsOn, state, code } = tournament
  const save = useTournamentAction((details: TournamentDetails) => updateTournament(id, details))
  const cancel = useTournamentAction((cancelled: boolean) => cancelTournament(id, cancelled))
  // Leaves before anything refreshes: this screen would find out that its tournament is gone, and go to Início.
  const remove = useTournamentAction(async () => {
    await deleteTournament(id)
    await navigate({ to: '/torneios', replace: true })
  })
  const goBack = () => void navigate({ to: '/torneios/$id', params: { id }, replace: true })
  const cancelled = state === 'cancelled'
  async function askToCancel() {
    if (await ask(t('tournament.cancelConfirm'), t('tournament.cancel'))) cancel.mutate(true, { onSuccess: goBack })
  }
  async function askToDelete() {
    if (await ask(t('tournament.deleteConfirm', { name }), t('tournament.delete'))) remove.mutate(undefined)
  }
  return (
    <>
      {isOpenTournament(state) ? (
        <DetailsForm start={{ name, venue, address, startsOn }} fixedDay={tournament.matches.some(hasBegun)} busy={save.isPending} error={save.error} button={t('tournament.save')} onSubmit={(details) => save.mutate(details, { onSuccess: goBack })} />
      ) : (
        <Notice tone="warn">{t(`tournament.stateText.${state}`)}</Notice>
      )}
      {(isOpenTournament(state) || cancelled) && (
        <section className="mt-4 flex flex-col gap-2 border-t border-line pt-5">
          {code ? (
            <>
              {cancelled ? (
                <SecondaryButton type="button" disabled={!online || cancel.isPending} onClick={() => cancel.mutate(false, { onSuccess: goBack })}>
                  {t('tournament.uncancel')}
                </SecondaryButton>
              ) : (
                <DangerButton type="button" disabled={!online || cancel.isPending} onClick={() => void askToCancel()}>
                  {t('tournament.cancel')}
                </DangerButton>
              )}
              <ErrorNotice error={cancel.error} />
            </>
          ) : (
            <>
              <DangerButton type="button" disabled={!online || remove.isPending} onClick={() => void askToDelete()}>
                {t('tournament.delete')}
              </DangerButton>
              <ErrorNotice error={remove.error} />
            </>
          )}
        </section>
      )}
    </>
  )
}
