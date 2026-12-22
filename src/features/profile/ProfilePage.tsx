import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, LoadingScreen, SectionLabel, TabScreen } from '@/components/bits'
import { InstallButton } from '@/components/InstallButton'
import { IconChevron, IconPin } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { useCurrentProfile } from '@/app/profileContext'
import { confirmAndResetDemo, useAction, useProfileExtras } from '@/data/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { DAYS_MONDAY_FIRST, initials } from '@/lib/format'
import { IS_DEMO } from '@/lib/demoMode'
import { isValidDisplayName } from '@/lib/validation'
import { POSITIONS, useSaveProfile, type Position } from './useProfile'

const RADII = [2, 5, 10] as const

export function ProfilePage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const extras = useProfileExtras()
  const savePrefs = useAction((api, change: Parameters<typeof api.savePrefs>[0]) => api.savePrefs(change))
  const [editing, setEditing] = useState(false)

  if (!extras.data) return <LoadingScreen />
  const { prefs, teams, stats } = extras.data
  const open = prefs?.open_for_match ?? false

  const chip = (on: boolean) => (on ? 'border-accent bg-accent text-bg' : 'border-line bg-surface-2 text-ink hover:border-muted')

  const header = (
    <header className="flex items-center gap-3.5 px-4 pb-2 pt-4">
      <Avatar initials={initials(profile.display_name)} size={60} highlight />
      <div className="min-w-0 flex-1">
        <h1 className="m-0 truncate font-display text-[28px] font-bold leading-none">{profile.display_name}</h1>
        <div className="mt-1 text-[13px] text-muted">
          {[profile.position && t(`profile.positions.${profile.position as Position}`), prefs?.area_label].filter(Boolean).join(' · ')}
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

      <div className="grid grid-cols-3 rounded-[14px] border border-line bg-surface">
        <Stat value={String(stats.games)} label={t('profilePage.games')} />
        <Stat value={stats.attendancePct === null ? '—' : `${stats.attendancePct}%`} label={t('profilePage.attendance')} accent className="border-x border-line" />
        <Stat value={String(stats.teams)} label={t('profilePage.teams')} />
      </div>

      {prefs && (
        <section aria-labelledby="aberto" className={`flex flex-col gap-3 rounded-[14px] border bg-surface p-3.5 ${open ? 'border-accent' : 'border-line'}`}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 id="aberto" className="m-0 text-base font-bold">
                {t('profilePage.openTitle')}
              </h2>
              <div className="mt-1 text-xs leading-snug text-muted">{t('profilePage.openText')}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={open}
              aria-labelledby="aberto"
              onClick={() => savePrefs.mutate([{ open_for_match: !open }])}
              className={`relative h-8 w-[52px] shrink-0 rounded-full ${open ? 'bg-accent' : 'bg-[#3a4250]'}`}
            >
              <span className={`absolute top-1 h-6 w-6 rounded-full transition-all ${open ? 'left-6 bg-bg' : 'left-1 bg-soft'}`} />
            </button>
          </div>
          {open && (
            <div className="flex flex-col gap-3">
              <div>
                <div className="mb-1.5 text-xs font-semibold text-soft">{t('profilePage.radius')}</div>
                <div role="group" aria-label={t('profilePage.radiusLabel')} className="flex gap-1.5">
                  {RADII.map((km) => (
                    <button
                      key={km}
                      type="button"
                      aria-pressed={prefs.max_distance_km === km}
                      onClick={() => savePrefs.mutate([{ max_distance_km: km }])}
                      className={`h-[38px] flex-1 rounded-full border text-[13px] font-semibold ${chip(prefs.max_distance_km === km)}`}
                    >
                      {km} km
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold text-soft">{t('profilePage.days')}</div>
                <div role="group" aria-label={t('profilePage.daysLabel')} className="grid grid-cols-7 gap-1">
                  {DAYS_MONDAY_FIRST.map((label, day) => {
                    const on = prefs.available_days.includes(day)
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          savePrefs.mutate([{ available_days: on ? prefs.available_days.filter((d) => d !== day) : [...prefs.available_days, day].sort() }])
                        }
                        className={`h-[38px] rounded-lg border p-0 text-xs font-semibold ${chip(on)}`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-[10px] bg-surface-2 px-3 py-2.5">
                <IconPin className="shrink-0 text-accent" />
                <div className="min-w-0 flex-1 text-[13px]">
                  {t('profilePage.area', { area: prefs.area_label })}
                  <div className="mt-0.5 text-[11px] text-muted">{t('profilePage.areaNote')}</div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="eq" className="flex flex-col gap-2">
        <SectionLabel id="eq" className="mt-1">
          {t('profilePage.myTeams')}
        </SectionLabel>
        {teams.length === 0 && (
          <Link to="/" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 text-sm hover:border-muted">
            <span className="flex-1 text-muted">{t('home.noTeamTitle')}</span>
            <span className="font-semibold text-accent">{t('noTeam.createOrJoin')}</span>
          </Link>
        )}
        {teams.map((team) => (
          <Link key={team.id} to="/" className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-muted">
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-accent bg-surface-2 font-display text-sm font-bold text-accent">
              {initials(team.name)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{team.name}</div>
              <div className="text-xs text-muted">{team.role}</div>
            </div>
            <IconChevron className="text-muted" />
          </Link>
        ))}
      </section>

      <div className="lg:hidden">
        <InstallButton variant="card" />
      </div>

      <section aria-labelledby="notif" className="flex flex-col gap-2">
        <SectionLabel id="notif" className="mt-1">
          {t('profilePage.notifications')}
        </SectionLabel>
        <div className="rounded-xl border border-line bg-surface p-3 text-[13px] leading-snug text-soft">{t('profilePage.notifDemo')}</div>
      </section>

      <div className="mt-2 flex flex-col gap-2">
        <SecondaryButton type="button" onClick={() => void signOut().then(() => navigate({ to: '/', replace: true }))}>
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
      </div>
    </TabScreen>
  )
}

function Stat({ value, label, accent, className = '' }: { value: string; label: string; accent?: boolean; className?: string }) {
  return (
    <div className={`p-2.5 text-center ${className}`}>
      <div className={`font-display text-[26px] font-bold leading-none ${accent ? 'text-accent' : ''}`}>{value}</div>
      <div className="mt-1 text-[11px] text-muted">{label}</div>
    </div>
  )
}

function EditProfile({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const save = useSaveProfile(profile.id)
  const [name, setName] = useState(profile.display_name)
  const [position, setPosition] = useState<Position | null>((profile.position as Position | null) ?? null)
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
      <div role="group" aria-label={t('profile.positionLabel')} className="grid grid-cols-2 gap-2">
        {POSITIONS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={position === p}
            onClick={() => setPosition(p)}
            className={`h-11 rounded-xl border text-sm font-semibold ${position === p ? 'border-accent bg-accent text-bg' : 'border-line bg-surface-2 text-ink'}`}
          >
            {t(`profile.positions.${p}`)}
          </button>
        ))}
      </div>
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
