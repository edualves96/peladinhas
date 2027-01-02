import { Link, Navigate, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, SectionTitle } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { Field, useFormError } from '@/components/fields'
import { PrimaryButton, TextInput } from '@/components/ui'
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
  const wrong = useFormError<'name' | 'city' | 'time' | 'venue' | 'price'>()

  if (!mine.data) return <LoadingScreen query={mine} />
  // Demo accounts have a single team.
  if (IS_DEMO && mine.data.length > 0) return <Navigate to="/equipa" replace />

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const euros = Number(price.trim().replace(',', '.') || '0')
    if (name.trim().length < 2) return wrong.refuse(form, 'name', t('newTeam.errorName'))
    if (city.trim().length < 2) return wrong.refuse(form, 'city', t('newTeam.errorCity'))
    if (IS_DEMO) {
      if (!time) return wrong.refuse(form, 'time', t('newTeam.errorTime'))
      if (!venue.trim()) return wrong.refuse(form, 'venue', t('newTeam.errorVenue'))
      if (!Number.isFinite(euros) || euros < 0 || euros > 1000) return wrong.refuse(form, 'price', t('newTeam.errorPrice'))
    }
    wrong.clear()
    const game = IS_DEMO ? { weekday, time, venue, costCents: Math.round(euros * 100) } : undefined
    create.mutate([{ name, city, game }], {
      onSuccess: (teamId) => {
        switchTeam(teamId)
        void navigate(challenge && !IS_DEMO ? { to: '/desafio/$code', params: { code: challenge }, replace: true } : { to: '/equipa', replace: true })
      },
    })
  }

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
        <Field label={t('newTeam.name')} error={wrong.of('name')}>
          {(input) => <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={t('newTeam.namePlaceholder')} maxLength={40} autoComplete="off" autoFocus {...input} />}
        </Field>
        <Field label={t('newTeam.city')} error={wrong.of('city')}>
          {(input) => <TextInput value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('newTeam.cityPlaceholder')} maxLength={40} autoComplete="off" {...input} />}
        </Field>

        {IS_DEMO && (
          <>
            <SectionTitle className="mt-2">{t('newTeam.gameTitle')}</SectionTitle>
            <Choice label={t('newTeam.day')} value={weekday} onChange={setWeekday} options={DAYS_MONDAY_FIRST.map((day, i) => ({ value: i, label: day }))} />
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('newTeam.time')} error={wrong.of('time')}>
                {(input) => <TextInput value={time} onChange={(e) => setTime(e.target.value)} type="time" className="[color-scheme:dark]" {...input} />}
              </Field>
              <Field label={t('newTeam.price')} error={wrong.of('price')}>
                {(input) => <TextInput value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" maxLength={7} {...input} />}
              </Field>
            </div>
            <Field label={t('newTeam.venue')} error={wrong.of('venue')}>
              {(input) => <TextInput value={venue} onChange={(e) => setVenue(e.target.value)} placeholder={t('newTeam.venuePlaceholder')} maxLength={60} autoComplete="off" {...input} />}
            </Field>
          </>
        )}

        {plan === 'no_trial' && <Notice tone="warn">{t('newTeam.noTrial')}</Notice>}
        <ErrorNotice error={create.error} />
        {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
        <PrimaryButton type="submit" disabled={create.isPending || !online}>
          {t('newTeam.create')}
        </PrimaryButton>
        {plan !== 'no_trial' && <p className="m-0 text-center text-sm text-muted">{t(IS_DEMO ? 'newTeam.planNoteDemo' : plan === 'trial' ? 'newTeam.planNoteTrial' : 'newTeam.planNote')}</p>}
      </form>
    </DetailScreen>
  )
}
