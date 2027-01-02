import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, useFormError } from '@/components/fields'
import { DangerButton, inputClass, PrimaryButton, TextInput } from '@/components/ui'
import { toLink, type ExternalTournamentVM } from '@/data/externals'
import { removeExternalTournament, saveExternalTournament } from '@/data/liveManagers'
import { addDays } from '@/data/plan'
import { useExternalTournaments } from '@/features/tournament/hooks'
import { NeedsOnline } from '@/features/tournament/OwnerScreen'
import { dateValue } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useGestorAction } from './hooks'

const LIST = { to: '/torneios', search: { ver: 'externos' }, replace: true } as const

/** Writes a tournament that's played outside 5aside, for the tab Torneios externos. Without an id, a new one. */
export function ExternalPage({ id }: { id?: string }) {
  const { t } = useTranslation()
  const query = useExternalTournaments()
  const back = (
    <Link to="/torneios" search={{ ver: 'externos' }} aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  if (id && !query.data) return <LoadingScreen query={query} gone="tournament" />
  const old = query.data?.find((x) => x.id === id)
  return (
    <DetailScreen header={<PageHeader title={t(id ? 'gestor.external.edit' : 'gestor.external.add')} back={back} />}>
      {id && !old ? <p className="m-0 text-base text-muted">{t('errors.external_not_found')}</p> : <ExternalForm old={old} />}
    </DetailScreen>
  )
}

function ExternalForm({ old }: { old?: ExternalTournamentVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  // Made once, so that sending it again counts once.
  const [id] = useState(() => old?.id ?? crypto.randomUUID())
  const [name, setName] = useState(old?.name ?? '')
  const [place, setPlace] = useState(old?.place ?? '')
  const [firstDay, setFirstDay] = useState(old?.firstDay ?? '')
  const [lastDay, setLastDay] = useState(old && old.lastDay !== old.firstDay ? old.lastDay : '')
  const [link, setLink] = useState(old?.link ?? '')
  const [info, setInfo] = useState(old?.info ?? '')
  const wrong = useFormError<'name' | 'place' | 'first' | 'last' | 'link'>()
  // Both leave before anything refreshes, or this screen would find out that its tournament is gone.
  const save = useGestorAction(async (tournament: ExternalTournamentVM) => {
    await saveExternalTournament(tournament, !old)
    await navigate(LIST)
  })
  const remove = useGestorAction(async () => {
    await removeExternalTournament(id)
    await navigate(LIST)
  })
  const busy = save.isPending || remove.isPending
  const today = dateValue(new Date())

  async function askToRemove() {
    if (await ask(t('gestor.external.removeConfirm', { name: old!.name }), t('gestor.external.remove'))) remove.mutate(undefined)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const last = lastDay || firstDay
    const address = link.trim() ? toLink(link) : null
    if (name.trim().length < 3) return wrong.refuse(form, 'name', t('tournament.errorName'))
    if (place.trim().length < 2) return wrong.refuse(form, 'place', t('gestor.external.errorPlace'))
    if (!firstDay) return wrong.refuse(form, 'first', t('tournament.errorDay'))
    if (last < firstDay || (!old && last < today) || last > addDays(firstDay, 366) || firstDay > addDays(today, 366)) return wrong.refuse(form, 'last', t('errors.bad_days'))
    if (link.trim() && !address) return wrong.refuse(form, 'link', t('gestor.external.errorLink'))
    wrong.clear()
    save.mutate({ id, name, place, firstDay, lastDay: last, link: address, info })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="m-0 text-sm text-muted">{t('gestor.external.text')}</p>
      <Field label={t('tournament.name')} error={wrong.of('name')}>
        {(input) => <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={t('gestor.external.nameExample')} maxLength={80} autoComplete="off" {...input} />}
      </Field>
      <Field label={t('tournament.venue')} error={wrong.of('place')}>
        {(input) => <TextInput value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t('gestor.external.placeExample')} maxLength={120} autoComplete="off" {...input} />}
      </Field>
      <div className="grid items-start gap-3 min-[360px]:grid-cols-2">
        <Field label={t('tournament.firstDay')} error={wrong.of('first')}>
          {(input) => <TextInput type="date" value={firstDay} max={addDays(today, 366)} onChange={(e) => setFirstDay(e.target.value)} className="px-3! [color-scheme:dark]" {...input} />}
        </Field>
        <Field label={t('gestor.external.lastDay')} error={wrong.of('last')}>
          {(input) => <TextInput type="date" value={lastDay} min={firstDay || today} onChange={(e) => setLastDay(e.target.value)} className="px-3! [color-scheme:dark]" {...input} />}
        </Field>
        <p className="m-0 -mt-1 text-sm text-muted min-[360px]:col-span-2">{t('gestor.external.lastDayText')}</p>
      </div>
      <Field label={t('gestor.external.link')} error={wrong.of('link')}>
        {(input) => <TextInput type="text" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('gestor.external.linkExample')} maxLength={450} autoComplete="off" autoCapitalize="none" spellCheck={false} {...input} />}
      </Field>
      <div className="flex flex-col gap-2">
        <Field label={t('gestor.external.info')}>
          {() => <textarea value={info} onChange={(e) => setInfo(e.target.value)} rows={Math.min(10, Math.max(3, info.split('\n').length + 1))} placeholder={t('gestor.external.infoExample')} maxLength={500} className={`${inputClass} resize-none py-3 font-normal`} />}
        </Field>
        <p className="m-0 text-sm text-muted">{t('gestor.external.infoText')}</p>
      </div>
      <ErrorNotice error={save.error ?? remove.error} />
      <NeedsOnline />
      <PrimaryButton type="submit" disabled={busy || !online}>
        {t(old ? 'tournament.save' : 'gestor.external.add')}
      </PrimaryButton>
      {old && (
        <DangerButton type="button" disabled={busy || !online} onClick={() => void askToRemove()}>
          {t('gestor.external.remove')}
        </DangerButton>
      )}
    </form>
  )
}
