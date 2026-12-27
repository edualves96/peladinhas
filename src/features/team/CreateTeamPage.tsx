import { Link, Navigate, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, SectionLabel } from '@/components/bits'
import { ErrorText, PrimaryButton, TextInput } from '@/components/ui'
import { ErrorNotice } from '@/components/ErrorNotice'
import { useMyTeams, useNewTeamPlan, useSwitchTeam, useTeamAction } from '@/data/queries'
import type { NewTeam } from '@/data/teams'
import { IS_DEMO } from '@/lib/demoMode'
import { useOnline } from '@/lib/useOnline'
import { DAYS_MONDAY_FIRST } from '@/lib/format'

const THURSDAY = 3

/**
 * A new team. Whoever creates it is admin and captain. The demo also asks for its weekly game, to show it all in one go.
 * With `challenge`, someone without a team opened that link: they go back to it once they have one.
 */
export function CreateTeamPage({ challenge }: { challenge?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const mine = useMyTeams()
  const { data: plan } = useNewTeamPlan()
  const switchTeam = useSwitchTeam()
  const online = useOnline() || IS_DEMO
  const create = useTeamAction((api, team: NewTeam) => api.createTeam(team))
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [weekday, setWeekday] = useState(THURSDAY)
  const [time, setTime] = useState('21:00')
  const [venue, setVenue] = useState('')
  const [price, setPrice] = useState('50')
  const [error, setError] = useState<string | null>(null)

  if (!mine.data) return <LoadingScreen query={mine} />
  // Demo accounts have a single team.
  if (IS_DEMO && mine.data.length > 0) return <Navigate to="/equipa" replace />

  function submit(event: FormEvent) {
    event.preventDefault()
    const euros = Number(price.trim().replace(',', '.') || '0')
    if (name.trim().length < 2) return setError(t('newTeam.errorName'))
    if (city.trim().length < 2) return setError(t('newTeam.errorCity'))
    if (IS_DEMO) {
      if (!time) return setError(t('newTeam.errorTime'))
      if (!venue.trim()) return setError(t('newTeam.errorVenue'))
      if (!Number.isFinite(euros) || euros < 0 || euros > 1000) return setError(t('newTeam.errorPrice'))
    }
    setError(null)
    const game = IS_DEMO ? { weekday, time, venue, costCents: Math.round(euros * 100) } : undefined
    create.mutate([{ name, city, game }], {
      onSuccess: (teamId) => {
        switchTeam(teamId)
        void navigate(challenge && !IS_DEMO ? { to: '/desafio/$code', params: { code: challenge }, replace: true } : { to: '/equipa', replace: true })
      },
    })
  }

  const label = 'flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-soft'
  const header = (
    <PageHeader
      title={t('newTeam.title')}
      back={
        <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )

  return (
    <DetailScreen header={header}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {challenge && <Notice>{t('challenge.afterTeam')}</Notice>}
        <label className={label}>
          {t('newTeam.name')}
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={t('newTeam.namePlaceholder')} maxLength={40} autoComplete="off" autoFocus />
        </label>
        <label className={label}>
          {t('newTeam.city')}
          <TextInput value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('newTeam.cityPlaceholder')} maxLength={40} autoComplete="off" />
        </label>

        {IS_DEMO && (
          <>
            <SectionLabel className="mt-2">{t('newTeam.gameTitle')}</SectionLabel>
            <div>
              <div className="mb-1.5 text-sm font-semibold text-soft">{t('newTeam.day')}</div>
              <div role="group" aria-label={t('newTeam.day')} className="grid grid-cols-7 gap-1">
                {DAYS_MONDAY_FIRST.map((day, i) => (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={weekday === i}
                    onClick={() => setWeekday(i)}
                    className={`h-11 rounded-lg border p-0 text-xs font-semibold ${weekday === i ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-ink hover:border-muted'}`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>
                {t('newTeam.time')}
                <TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} className="[color-scheme:dark]" />
              </label>
              <label className={label}>
                {t('newTeam.price')}
                <TextInput inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={7} />
              </label>
            </div>
            <label className={label}>
              {t('newTeam.venue')}
              <TextInput value={venue} onChange={(e) => setVenue(e.target.value)} placeholder={t('newTeam.venuePlaceholder')} maxLength={60} autoComplete="off" />
            </label>
          </>
        )}

        {plan === 'no_trial' && <Notice tone="warn">{t('newTeam.noTrial')}</Notice>}
        {error ? <ErrorText>{error}</ErrorText> : <ErrorNotice error={create.error} />}
        {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
        <PrimaryButton type="submit" disabled={create.isPending || !online}>
          {t('newTeam.create')}
        </PrimaryButton>
        {plan !== 'no_trial' && <p className="m-0 text-center text-xs leading-relaxed text-muted">{t(IS_DEMO ? 'newTeam.planNoteDemo' : plan === 'trial' ? 'newTeam.planNoteTrial' : 'newTeam.planNote')}</p>}
      </form>
    </DetailScreen>
  )
}
