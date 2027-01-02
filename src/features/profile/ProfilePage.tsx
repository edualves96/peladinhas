import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { List, Panel, RowArrow, rowClass, RowText, Section, SectionTitle, TabScreen, titleClass } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, focusWrong } from '@/components/fields'
import { InstallButton } from '@/components/InstallButton'
import { SiteLinks } from '@/components/SiteLinks'
import { PrimaryButton, quietLinkClass, SecondaryButton, Switch, TextInput, textLinkClass } from '@/components/ui'
import { useCurrentProfile } from '@/app/profileContext'
import { confirmAndResetDemo, useManagerRole, useMyTeams, useSwitchTeam, useUnsentAnswers } from '@/data/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { PushSettings } from '@/features/notifications/PushSettings'
import { IS_DEMO } from '@/lib/demoMode'
import { toPosition, type Position } from '@/lib/positions'
import { useOnline } from '@/lib/useOnline'
import { isValidDisplayName } from '@/lib/validation'
import { DemoProfileSections } from './DemoProfileSections'
import { OpenForMatch } from './OpenForMatch'
import { PositionPicker } from './PositionPicker'
import { useEmailAlerts, useSaveProfile } from './useProfile'

export function ProfilePage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const teams = useMyTeams()
  const switchTeam = useSwitchTeam()
  const unsent = useUnsentAnswers()
  const [editing, setEditing] = useState(false)

  const currentPosition = toPosition(profile.position)

  async function leave() {
    if (unsent.any && !(await ask(t('home.unsent'), t('home.signOut')))) return
    unsent.forget()
    await signOut()
    await navigate({ to: '/', replace: true })
  }

  const header = (
    <header className="px-4 pb-2 pt-4">
      <h1 className={titleClass}>{profile.display_name}</h1>
      {currentPosition && <p className="m-0 mt-1 text-base text-muted">{t(`profile.positions.${currentPosition}`)}</p>}
    </header>
  )

  return (
    <TabScreen header={header}>
      {editing ? (
        <EditProfile onDone={() => setEditing(false)} />
      ) : (
        <button type="button" onClick={() => setEditing(true)} className={`${textLinkClass} -my-3 self-start`}>
          {t('profilePage.edit')}
        </button>
      )}

      {!IS_DEMO && <GestorLink />}
      {IS_DEMO && <DemoProfileSections />}
      <OpenForMatch />

      <Section title={t('profilePage.myTeams')}>
        <List>
          {teams.data?.length === 0 && (
            <Link to="/" className={rowClass}>
              <RowText title={t('home.noTeamTitle')}>{t('noTeam.createOrJoin')}</RowText>
              <RowArrow />
            </Link>
          )}
          {teams.data?.map((team) => (
            <Link key={team.id} to="/" onClick={() => switchTeam(team.id)} className={rowClass}>
              <RowText title={team.name}>{[team.role.isAdmin && t('common.admin'), team.role.isCaptain && t('common.captain')].filter(Boolean).join(' · ') || t('common.member')}</RowText>
              <RowArrow />
            </Link>
          ))}
        </List>
        {!IS_DEMO && !!teams.data?.length && (
          <Link to="/equipa/nova" className={`${textLinkClass} -my-2 self-start`}>
            {t('profilePage.otherTeam')}
          </Link>
        )}
      </Section>

      <Section title={t('profilePage.notifications')}>
        {IS_DEMO ? (
          <p className="m-0 text-sm text-muted">{t('profilePage.notifDemo')}</p>
        ) : (
          <>
            <PushSettings />
            <EmailAlerts />
          </>
        )}
      </Section>

      <div className="mt-2 flex flex-col gap-2">
        <div className="lg:hidden">
          <InstallButton />
        </div>
        <SecondaryButton type="button" onClick={() => void leave()}>
          {t('home.signOut')}
        </SecondaryButton>
        {IS_DEMO && (
          <button
            type="button"
            onClick={() => void confirmAndResetDemo(t('profilePage.resetConfirm'), t('demo.restart'))}
            className={`${quietLinkClass} self-center`}
          >
            {t('profilePage.reset')}
          </button>
        )}
        <SiteLinks pages={['/contacto', '/privacidade', '/patrocinios']} className="text-sm text-muted" />
      </div>
    </TabScreen>
  )
}

/** For whoever runs the app: the way into the dashboard. */
function GestorLink() {
  const { t } = useTranslation()
  const { data: role } = useManagerRole()
  if (!role) return null
  return (
    <List>
      <Link to="/gestor" className={rowClass}>
        <RowText title={t('gestor.enter')}>{t('gestor.enterText')}</RowText>
        <RowArrow />
      </Link>
    </List>
  )
}

/** Emails are the backup for people without notifications, so they're on unless someone turns them off. */
function EmailAlerts() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const online = useOnline()
  const save = useEmailAlerts(profile.id)
  // A copy saved on the device before M3 doesn't have this yet.
  const on = save.isPending ? save.variables : (profile.email_alerts ?? true)
  return (
    <Panel as="div">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div id="emails" className="text-base font-semibold">
            {t('profilePage.emails')}
          </div>
          <p className="m-0 mt-0.5 text-sm text-muted">{t('profilePage.emailsText')}</p>
        </div>
        <Switch on={on} onChange={(next) => save.mutate(next)} disabled={!online || save.isPending} labelledBy="emails" />
      </div>
      <ErrorNotice error={save.error} />
    </Panel>
  )
}

function EditProfile({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const save = useSaveProfile(profile.id)
  const [name, setName] = useState(profile.display_name)
  const [position, setPosition] = useState<Position | null>(toPosition(profile.position))
  const [nameError, setNameError] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isValidDisplayName(name)) {
      setNameError(true)
      focusWrong(event.currentTarget)
      return
    }
    save.mutate({ displayName: name, position }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4" noValidate>
      <SectionTitle>{t('profilePage.edit')}</SectionTitle>
      <Field label={t('profile.nameLabel')} error={nameError && t('profile.nameError')}>
        {(input) => <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus {...input} />}
      </Field>
      <PositionPicker value={position} onChange={setPosition} />
      <ErrorNotice error={save.error} />
      <div className="grid grid-cols-2 gap-2">
        <SecondaryButton type="button" onClick={onDone}>
          {t('profilePage.cancel')}
        </SecondaryButton>
        <PrimaryButton type="submit" disabled={save.isPending}>
          {t('profilePage.save')}
        </PrimaryButton>
      </div>
    </form>
  )
}
