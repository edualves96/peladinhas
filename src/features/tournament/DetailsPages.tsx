import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, Notice, PageHeader } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { cancelTournament, createTournament, deleteTournament, updateTournament } from '@/data/liveTournaments'
import { FORMATS, hasBegun, isOpenTournament, type MyTournamentVM, type TournamentDetails, type TournamentFormat } from '@/data/tournaments'
import { addDays } from '@/data/plan'
import { dateValue } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useMyTournaments, useTournamentAction } from './hooks'
import { fieldLabel, NeedsOnline, OwnerScreen, Tick } from './OwnerScreen'

/** "Todos contra todos", "Eliminatórias" or "Grupos", with what the chosen one means. */
export function FormatChoice({ value, onChange }: { value: TournamentFormat; onChange: (format: TournamentFormat) => void }) {
  const { t } = useTranslation()
  return (
    <div>
      <Choice label={t('tournament.format')} value={value} onChange={onChange} options={FORMATS.map((f) => ({ value: f, label: t(`tournament.formatShort.${f}`) }))} />
      <p className="m-0 mt-1.5 text-xs leading-snug text-muted">{t(`tournament.formatText.${value}`)}</p>
    </div>
  )
}

/** The name, the place and the first day. */
function DetailsForm({ start, fixedDay = false, busy, error, button, onSubmit, children }: { start: TournamentDetails; fixedDay?: boolean; busy: boolean; error: Error | null; button: string; onSubmit: (details: TournamentDetails) => boolean | void; children?: ReactNode }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [details, setDetails] = useState(start)
  const [problem, setProblem] = useState<string | null>(null)
  const today = dateValue(new Date())
  const set = (change: Partial<TournamentDetails>) => setDetails({ ...details, ...change })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (details.name.trim().length < 3) return setProblem(t('tournament.errorName'))
    if (details.venue.trim().length < 2) return setProblem(t('gameForm.errorVenue'))
    if (!details.startsOn) return setProblem(t('tournament.errorDay'))
    setProblem(null)
    onSubmit(details)
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <label className={fieldLabel}>
        {t('tournament.name')}
        <TextInput value={details.name} onChange={(e) => set({ name: e.target.value })} placeholder={t('tournament.nameExample')} maxLength={60} autoComplete="off" />
      </label>
      <label className={fieldLabel}>
        {t('tournament.venue')}
        <TextInput value={details.venue} onChange={(e) => set({ venue: e.target.value })} placeholder={t('tournament.venueExample')} maxLength={80} autoComplete="off" />
      </label>
      <label className={fieldLabel}>
        {t('gameForm.address')}
        <TextInput value={details.address} onChange={(e) => set({ address: e.target.value })} placeholder={t('gameForm.addressPlaceholder')} maxLength={120} autoComplete="off" />
      </label>
      <label className={fieldLabel}>
        {t('tournament.firstDay')}
        <TextInput type="date" value={details.startsOn} disabled={fixedDay} min={start.startsOn && start.startsOn < today ? start.startsOn : today} max={addDays(today, 366)} onChange={(e) => set({ startsOn: e.target.value })} className="[color-scheme:dark] disabled:opacity-60" />
        {fixedDay && <span className="text-xs font-normal text-muted">{t('tournament.dayFixed')}</span>}
      </label>
      {children}
      {problem ? <ErrorText>{problem}</ErrorText> : <ErrorNotice error={error} />}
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
  // Asked once: the database remembers it from the first one.
  const saidSo = !!useMyTournaments().data?.some((x) => x.mine)
  const back = (
    <Link to="/torneios" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  return (
    <DetailScreen header={<PageHeader title={t('tournament.create')} back={back} />}>
      <p className="m-0 text-sm leading-relaxed text-soft">{t('tournament.newText')}</p>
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
        <div>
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
          <p className="m-0 mt-1.5 text-xs leading-snug text-muted">{t('tournament.minorsText')}</p>
          {minorsMissing && <ErrorText>{t('tournament.minorsMissing')}</ErrorText>}
        </div>
        <Tick checked={listed} onChange={setListed}>
          <span className="font-semibold">{t('tournament.list.show')}</span>
          <span className="mt-0.5 block text-[13px] text-muted">
            {t('tournament.list.showText')} {t('tournament.list.showMinors')}
          </span>
        </Tick>
        {!saidSo && (
          <div>
            <Tick
              checked={adult}
              onChange={(on) => {
                setAdult(on)
                setMissing(false)
              }}
            >
              {t('tournament.adult')}
            </Tick>
            {missing && <ErrorText>{t('tournament.adultMissing')}</ErrorText>}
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
  return (
    <>
      {isOpenTournament(state) ? (
        <DetailsForm start={{ name, venue, address, startsOn }} fixedDay={tournament.matches.some(hasBegun)} busy={save.isPending} error={save.error} button={t('tournament.save')} onSubmit={(details) => save.mutate(details, { onSuccess: goBack })} />
      ) : (
        <Notice tone="warn">{t(`tournament.stateText.${state}`)}</Notice>
      )}
      {(isOpenTournament(state) || cancelled) && (
        <section className="mt-3 flex flex-col gap-2 border-t border-line pt-4">
          {code ? (
            <>
              <SecondaryButton type="button" disabled={!online || cancel.isPending} onClick={() => (cancelled || window.confirm(t('tournament.cancelConfirm'))) && cancel.mutate(!cancelled, { onSuccess: goBack })} className={cancelled ? '' : '!text-danger'}>
                {t(cancelled ? 'tournament.uncancel' : 'tournament.cancel')}
              </SecondaryButton>
              <ErrorNotice error={cancel.error} />
            </>
          ) : (
            <>
              <SecondaryButton type="button" disabled={!online || remove.isPending} onClick={() => window.confirm(t('tournament.deleteConfirm', { name })) && remove.mutate(undefined)} className="!text-danger">
                {t('tournament.delete')}
              </SecondaryButton>
              <ErrorNotice error={remove.error} />
            </>
          )}
        </section>
      )}
    </>
  )
}
