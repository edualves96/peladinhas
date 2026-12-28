import { Link } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton, Switch, TextInput } from '@/components/ui'
import { TEAM_BANDS, type Level, type OpenTeamInput, type OpenTeamVM } from '@/data/matches'
import { useMatchAction, useOpenTeam, useSaveOpenTeam } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { PlanNotice } from '@/features/plan/PlanNotice'
import { DAYS_MONDAY_FIRST } from '@/lib/format'
import { parsePhone, showPhone } from '@/lib/phone'
import { usePushState } from '@/lib/push'
import { useOnline } from '@/lib/useOnline'
import { LevelChoice } from './LevelChoice'

const textButton = 'h-9 self-start text-[13px] font-semibold text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50'

/** Equipa → Desafios: whether other teams can find this one, my phone number, and the teams it doesn't want to hear from. */
export function OpenTeamPage({ teamId }: { teamId: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const settings = useOpenTeam(teamId)
  const page = (children: ReactNode) => (
    <DetailScreen
      header={
        <PageHeader
          title={settings.data ? `${t('openTeam.title')} · ${settings.data.team}` : t('openTeam.title')}
          back={
            <Link to="/equipa" aria-label={t('common.back')} className={backLinkClass}>
              <BackIcon />
            </Link>
          }
        />
      }
    >
      {children}
    </DetailScreen>
  )
  if (settings.error instanceof RefusedError) return page(<Notice tone="warn">{t('openTeam.staffOnly')}</Notice>)
  // Never kept on the device, so without signal there's nothing to show.
  if (!settings.data) return online ? <LoadingScreen query={settings} /> : page(<Notice tone="warn">{t('offline.needed')}</Notice>)
  const saved = settings.data
  return page(
    <>
      <PlanNotice teamId={teamId} onlyPaused />
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <Open teamId={teamId} saved={saved} />
      <Phone key={saved.phone} teamId={teamId} saved={saved.phone} />
      {saved.blocked.length > 0 && <Blocked teamId={teamId} teams={saved.blocked} />}
    </>,
  )
}

function Open({ teamId, saved }: { teamId: string; saved: OpenTeamVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const push = usePushState()
  const save = useSaveOpenTeam(teamId)
  const forget = useMatchAction((api) => api.forgetTeamArea(teamId))
  const [asking, setAsking] = useState(false)
  const [chosen, setLevel] = useState<Level | null>(null)
  const { open, maxKm, days } = saved
  const level = chosen ?? saved.level
  const change = (next: Partial<OpenTeamInput>) => level && save.mutate({ open, level, maxKm, days, adult: false, ...next })
  const chip = (on: boolean) => `h-[38px] border font-semibold disabled:opacity-50 ${on ? 'border-accent bg-accent text-bg' : 'border-line bg-surface-2 text-ink hover:border-muted'}`
  const area = (className: string, children: ReactNode) => (
    <Link to="/desafios/$teamId/zona" params={{ teamId }} className={className}>
      {children}
    </Link>
  )

  // Asked every time: who's in the team changes.
  function toggle(on: boolean) {
    setAsking(on)
    if (!on) change({ open: false })
  }

  return (
    <Panel aria-labelledby="aberta" className={open ? 'border-accent!' : ''}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="aberta" className="m-0 text-base font-bold">
            {t('openTeam.open')}
          </h2>
          <p className="m-0 mt-1 text-xs leading-snug text-muted">{t('openTeam.text')}</p>
        </div>
        {saved.area && <Switch on={open} onChange={toggle} disabled={!online || save.isPending} labelledBy="aberta" />}
      </div>
      {!saved.area &&
        area(
          'flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 text-[15px] font-semibold hover:border-muted',
          <>
            <IconPin size={18} />
            {t('openTeam.chooseArea')}
          </>,
        )}
      {asking && !open && (
        <div className="flex flex-col gap-3 rounded-[10px] bg-surface-2 p-3" role="group" aria-labelledby="adultos">
          {!saved.level && <LevelChoice value={level} onChange={setLevel} />}
          <p id="adultos" className="m-0 text-sm leading-snug">
            {t('openTeam.adultQuestion', { team: saved.team })}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setAsking(false)} className="!h-11">
              {t('profilePage.cancel')}
            </SecondaryButton>
            <PrimaryButton
              type="button"
              disabled={!level}
              onClick={() => {
                setAsking(false)
                change({ open: true, adult: true })
              }}
              className="!h-11"
            >
              {t('openTeam.adultYes')}
            </PrimaryButton>
          </div>
        </div>
      )}
      {open && (
        <>
          <LevelChoice
            value={saved.level}
            onChange={(next) => {
              setLevel(next)
              change({ level: next })
            }}
          />
          <div>
            <div className="mb-1.5 text-sm font-semibold text-soft">{t('openTeam.radius')}</div>
            <div role="group" aria-label={t('openTeam.radiusLabel')} className="flex gap-1.5">
              {TEAM_BANDS.map((km) => (
                <button key={km} type="button" disabled={!online} aria-pressed={maxKm === km} onClick={() => change({ maxKm: km })} className={`flex-1 rounded-full text-[13px] ${chip(maxKm === km)}`}>
                  {km} km
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-semibold text-soft">{t('openTeam.days')}</div>
            <div role="group" aria-label={t('openTeam.daysLabel')} className="grid grid-cols-7 gap-1">
              {DAYS_MONDAY_FIRST.map((label, day) => {
                const on = days.includes(day)
                return (
                  // The last day stays: with none, nobody could ever find them. The switch above is for that.
                  <button key={label} type="button" disabled={!online || (on && days.length === 1)} aria-pressed={on} onClick={() => change({ days: on ? days.filter((d) => d !== day) : [...days, day].sort() })} className={`rounded-lg p-0 text-xs ${chip(on)}`}>
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
          {push !== 'on' && push !== 'checking' && <p className="m-0 text-[13px] leading-snug text-warn-ink">{t('openTeam.needsPush')}</p>}
        </>
      )}
      {saved.area && (
        <div className="flex items-center gap-2.5 rounded-[10px] bg-surface-2 px-3 py-2.5">
          <IconPin className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1 break-words text-[13px]">
            {t('openTeam.area', { area: saved.area })}
            <div className="mt-0.5 text-[11px] text-muted">{t('openTeam.areaNote')}</div>
          </div>
          {area('shrink-0 py-2 text-[13px] font-semibold text-accent hover:text-accent-hover', t('openTeam.changeArea'))}
        </div>
      )}
      <p className="m-0 text-xs leading-relaxed text-muted">{t('openTeam.privacy')}</p>
      {saved.area && (
        <button type="button" disabled={!online || forget.isPending} onClick={() => window.confirm(t('openTeam.confirmForget')) && forget.mutate([])} className={textButton}>
          {t('openTeam.forget')}
        </button>
      )}
      <ErrorNotice error={save.error ?? forget.error} />
    </Panel>
  )
}

/** Mine, not the team's: the captain and the admin each decide about their own. */
function Phone({ teamId, saved }: { teamId: string; saved: string | null }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [typed, setTyped] = useState(saved ? showPhone(saved) : '')
  const [wrong, setWrong] = useState(false)
  const save = useMatchAction((api, phone: string | null) => api.savePhone(teamId, phone))

  function submit(event: FormEvent) {
    event.preventDefault()
    const phone = parsePhone(typed)
    setWrong(!phone)
    if (phone) save.mutate([phone])
  }

  return (
    <Panel aria-labelledby="numero">
      <div>
        <h2 id="numero" className="m-0 text-base font-bold">
          {t('openTeam.phoneTitle')}
        </h2>
        <p className="m-0 mt-1 text-xs leading-snug text-muted">{t('openTeam.phoneText')}</p>
      </div>
      <form onSubmit={submit} className="flex gap-2" noValidate>
        <TextInput type="tel" inputMode="tel" autoComplete="tel" aria-label={t('openTeam.phoneLabel')} aria-invalid={wrong} placeholder={t('openTeam.phonePlaceholder')} maxLength={24} value={typed} onChange={(e) => setTyped(e.target.value)} className="min-w-0 flex-1" />
        <SecondaryButton type="submit" disabled={!online || save.isPending || !typed.trim() || (!!saved && parsePhone(typed) === saved)} className="!w-auto shrink-0">
          {t('openTeam.phoneSave')}
        </SecondaryButton>
      </form>
      {wrong && <ErrorText>{t('openTeam.phoneError')}</ErrorText>}
      <ErrorNotice error={save.error} />
      {saved && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span role="status" className="text-[13px] text-soft">
            {t('openTeam.phoneSaved')}
          </span>
          <button type="button" disabled={!online || save.isPending} onClick={() => save.mutate([null])} className={textButton}>
            {t('openTeam.phoneRemove')}
          </button>
        </div>
      )}
    </Panel>
  )
}

function Blocked({ teamId, teams }: { teamId: string; teams: OpenTeamVM['blocked'] }) {
  const { t } = useTranslation()
  const online = useOnline()
  const unblock = useMatchAction((api, id: string) => api.unblock(teamId, id))
  return (
    <Panel aria-labelledby="bloqueadas">
      <div>
        <h2 id="bloqueadas" className="m-0 text-base font-bold">
          {t('openTeam.blocked')}
        </h2>
        <p className="m-0 mt-1 text-xs leading-snug text-muted">{t('openTeam.blockedNote')}</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {teams.map((x) => (
          <li key={x.id} className="flex min-h-11 items-center gap-3 rounded-[10px] bg-surface-2 py-1 pl-3 pr-1">
            <span className="min-w-0 flex-1 break-words text-sm font-semibold">{x.name}</span>
            <button type="button" disabled={!online || unblock.isPending} onClick={() => unblock.mutate([x.id])} aria-label={t('openTeam.unblockTeam', { team: x.name })} className="h-10 shrink-0 rounded-lg px-2.5 text-[13px] font-semibold text-soft hover:bg-line hover:text-ink disabled:opacity-50">
              {t('openTeam.unblock')}
            </button>
          </li>
        ))}
      </ul>
      <ErrorNotice error={unblock.error} />
    </Panel>
  )
}
