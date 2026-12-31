import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, PageHeader } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, PrimaryButton, TextInput } from '@/components/ui'
import { toLink, type ExternalTournamentVM } from '@/data/externals'
import { removeExternalTournament, saveExternalTournament } from '@/data/liveManagers'
import { addDays } from '@/data/plan'
import { useExternalTournaments } from '@/features/tournament/hooks'
import { fieldLabel, NeedsOnline } from '@/features/tournament/OwnerScreen'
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
  if (id && !query.data) return <LoadingScreen query={query} />
  const old = query.data?.find((x) => x.id === id)
  return (
    <DetailScreen header={<PageHeader title={t(id ? 'gestor.external.edit' : 'gestor.external.add')} back={back} />}>
      {id && !old ? <p className="m-0 text-sm leading-relaxed text-soft">{t('errors.external_not_found')}</p> : <ExternalForm old={old} />}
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
  const [problem, setProblem] = useState<string | null>(null)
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

  function submit(event: FormEvent) {
    event.preventDefault()
    const last = lastDay || firstDay
    const address = link.trim() ? toLink(link) : null
    if (name.trim().length < 3) return setProblem(t('tournament.errorName'))
    if (place.trim().length < 2) return setProblem(t('gestor.external.errorPlace'))
    if (!firstDay) return setProblem(t('tournament.errorDay'))
    if (last < firstDay || (!old && last < today) || last > addDays(firstDay, 366) || firstDay > addDays(today, 366)) return setProblem(t('errors.bad_days'))
    if (link.trim() && !address) return setProblem(t('gestor.external.errorLink'))
    setProblem(null)
    save.mutate({ id, name, place, firstDay, lastDay: last, link: address, info })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="m-0 text-sm leading-relaxed text-soft">{t('gestor.external.text')}</p>
      <label className={fieldLabel}>
        {t('tournament.name')}
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={t('gestor.external.nameExample')} maxLength={80} autoComplete="off" />
      </label>
      <label className={fieldLabel}>
        {t('tournament.venue')}
        <TextInput value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t('gestor.external.placeExample')} maxLength={120} autoComplete="off" />
      </label>
      <div className="grid gap-3 min-[360px]:grid-cols-2">
        <label className={fieldLabel}>
          {t('tournament.firstDay')}
          <TextInput type="date" value={firstDay} max={addDays(today, 366)} onChange={(e) => setFirstDay(e.target.value)} className="!px-3 [color-scheme:dark]" />
        </label>
        <label className={fieldLabel}>
          {t('gestor.external.lastDay')}
          <TextInput type="date" value={lastDay} min={firstDay || today} onChange={(e) => setLastDay(e.target.value)} className="!px-3 [color-scheme:dark]" />
        </label>
        <p className="-mt-1.5 min-[360px]:col-span-2 mb-0 text-xs leading-snug text-muted">{t('gestor.external.lastDayText')}</p>
      </div>
      <label className={fieldLabel}>
        {t('gestor.external.link')}
        <TextInput type="text" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('gestor.external.linkExample')} maxLength={450} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </label>
      <label className={fieldLabel}>
        {t('gestor.external.info')}
        <textarea
          value={info}
          onChange={(e) => setInfo(e.target.value)}
          rows={Math.min(10, Math.max(3, info.split('\n').length + 1))}
          placeholder={t('gestor.external.infoExample')}
          maxLength={500}
          className="w-full resize-none rounded-xl border border-line bg-bg px-4 py-3 text-base font-normal text-ink outline-none placeholder:text-muted focus:border-accent"
        />
        <span className="text-xs font-normal leading-snug text-muted">{t('gestor.external.infoText')}</span>
      </label>
      {problem ? <ErrorText>{problem}</ErrorText> : <ErrorNotice error={save.error ?? remove.error} />}
      <NeedsOnline />
      <PrimaryButton type="submit" disabled={busy || !online}>
        {t(old ? 'tournament.save' : 'gestor.external.add')}
      </PrimaryButton>
      {old && (
        <button type="button" disabled={busy || !online} onClick={() => window.confirm(t('gestor.external.removeConfirm', { name: old.name })) && remove.mutate(undefined)} className="h-11 text-sm font-semibold text-danger hover:underline disabled:opacity-50">
          {t('gestor.external.remove')}
        </button>
      )}
    </form>
  )
}
