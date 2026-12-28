import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, SectionLabel, TabScreen } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { InstallButton } from '@/components/InstallButton'
import { SiteLinks } from '@/components/SiteLinks'
import { IconChart, IconChevron } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton, Switch, TextInput } from '@/components/ui'
import { useCurrentProfile } from '@/app/profileContext'
import { confirmAndResetDemo, useManagerRole, useMyTeams, useSwitchTeam, useUnsentAnswers } from '@/data/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { PushSettings } from '@/features/notifications/PushSettings'
import { initials } from '@/lib/format'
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
    if (unsent.any && !window.confirm(t('home.unsent'))) return
    unsent.forget()
    await signOut()
    await navigate({ to: '/', replace: true })
  }

  const header = (
    <header className="flex items-center gap-3.5 px-4 pb-2 pt-4">
      <Avatar initials={initials(profile.display_name)} size={60} highlight />
      <div className="min-w-0 flex-1">
        <h1 className="m-0 truncate font-display text-[28px] font-bold leading-none">{profile.display_name}</h1>
        <div className="mt-1 text-[13px] text-muted">
          {currentPosition && t(`profile.positions.${currentPosition}`)}
        </div>
      </div>
    </header>
  )

  return (
    <TabScreen header={header}>
      {editing ? (
        <EditProfile onDone={() => setEditing(false)} />
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
          {t('profilePage.edit')}
        </button>
      )}

      {!IS_DEMO && <GestorLink />}
      {IS_DEMO && <DemoProfileSections />}
      <OpenForMatch />

      <section aria-labelledby="eq" className="flex flex-col gap-2">
        <SectionLabel id="eq" className="mt-1">
          {t('profilePage.myTeams')}
        </SectionLabel>
        {teams.data?.length === 0 && (
          <Link to="/" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 text-sm hover:border-muted">
            <span className="flex-1 text-muted">{t('home.noTeamTitle')}</span>
            <span className="font-semibold text-accent">{t('noTeam.createOrJoin')}</span>
          </Link>
        )}
        {teams.data?.map((team) => (
          <Link key={team.id} to="/" onClick={() => switchTeam(team.id)} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-muted">
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-accent bg-surface-2 font-display text-sm font-bold text-accent">
              {initials(team.name)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{team.name}</div>
              <div className="text-xs text-muted">
                {[team.role.isAdmin && t('common.admin'), team.role.isCaptain && t('common.captain')].filter(Boolean).join(' · ') || t('common.member')}
              </div>
            </div>
            <IconChevron className="text-muted" />
          </Link>
        ))}
        {!IS_DEMO && !!teams.data?.length && (
          <Link to="/equipa/nova" className="self-start py-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
            {t('profilePage.otherTeam')}
          </Link>
        )}
      </section>

      <div className="lg:hidden">
        <InstallButton variant="card" />
      </div>

      <section aria-labelledby="notif" className="flex flex-col gap-2">
        <SectionLabel id="notif" className="mt-1">
          {t('profilePage.notifications')}
        </SectionLabel>
        {IS_DEMO ? (
          <div className="rounded-xl border border-line bg-surface p-3 text-[13px] leading-snug text-soft">{t('profilePage.notifDemo')}</div>
        ) : (
          <>
            <PushSettings />
            <EmailAlerts />
          </>
        )}
      </section>

      <div className="mt-2 flex flex-col gap-2">
        <SecondaryButton type="button" onClick={() => void leave()}>
          {t('home.signOut')}
        </SecondaryButton>
        {IS_DEMO && (
          <button
            type="button"
            onClick={() => confirmAndResetDemo(t('profilePage.resetConfirm'))}
            className="h-11 text-[13px] font-semibold text-muted hover:text-ink"
          >
            {t('profilePage.reset')}
          </button>
        )}
        <SiteLinks pages={['/contacto', '/privacidade', '/patrocinios']} className="text-[13px] text-muted" />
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
    <Link to="/gestor" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
      <IconChart className="text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('gestor.enter')}</span>
        <span className="block text-xs text-muted">{t('gestor.enterText')}</span>
      </span>
      <IconChevron className="text-muted" />
    </Link>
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
    <div className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface p-3.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div id="emails" className="text-sm font-semibold">
            {t('profilePage.emails')}
          </div>
          <div className="mt-1 text-xs leading-snug text-muted">{t('profilePage.emailsText')}</div>
        </div>
        <Switch on={on} onChange={(next) => save.mutate(next)} disabled={!online || save.isPending} labelledBy="emails" />
      </div>
      <ErrorNotice error={save.error} />
    </div>
  )
}

function EditProfile({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const save = useSaveProfile(profile.id)
  const [name, setName] = useState(profile.display_name)
  const [position, setPosition] = useState<Position | null>(toPosition(profile.position))
  const [nameError, setNameError] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!isValidDisplayName(name)) {
      setNameError(true)
      return
    }
    save.mutate({ displayName: name, position }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-[14px] border border-accent bg-surface p-3.5" noValidate>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-soft">
        {t('profile.nameLabel')}
        <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-invalid={nameError} />
        {nameError && <ErrorText>{t('profile.nameError')}</ErrorText>}
      </label>
      <PositionPicker value={position} onChange={setPosition} />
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
