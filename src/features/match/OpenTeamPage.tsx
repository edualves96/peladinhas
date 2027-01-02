import { Link } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, SectionTitle } from '@/components/bits'
import { Choice, DaysChoice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { focusWrong, useField } from '@/components/fields'
import { IconPin } from '@/components/icons'
import { PrimaryButton, quietLinkClass, SecondaryButton, secondaryClass, Switch, TextInput, textLinkClass } from '@/components/ui'
import { TEAM_BANDS, type Level, type OpenTeamInput, type OpenTeamVM } from '@/data/matches'
import { useMatchAction, useOpenTeam, useSaveOpenTeam } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { PlanNotice } from '@/features/plan/PlanNotice'
import { parsePhone, showPhone } from '@/lib/phone'
import { usePushState } from '@/lib/push'
import { useOnline } from '@/lib/useOnline'
import { LevelChoice } from './LevelChoice'

/** Equipa → Desafios: whether other teams can find this one, my phone number, and the teams it doesn't want to hear from. */
export function OpenTeamPage({ teamId }: { teamId: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const settings = useOpenTeam(teamId)
  const page = (children: ReactNode) => (
    <DetailScreen
      header={
        <PageHeader
          title={t('openTeam.title')}
          back={
            <Link to="/equipa" aria-label={t('common.back')} className={backLinkClass}>
              <BackIcon />
            </Link>
          }
        />
      }
    >
      {settings.data && <p className="m-0 -mt-3 break-words text-base text-muted">{settings.data.team}</p>}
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
    <Panel aria-labelledby="aberta">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <SectionTitle id="aberta">{t('openTeam.open')}</SectionTitle>
          <p className="m-0 mt-1 text-sm text-muted">{t('openTeam.text')}</p>
        </div>
        {saved.area && <Switch on={open} onChange={toggle} disabled={!online || save.isPending} labelledBy="aberta" />}
      </div>
      {!saved.area &&
        area(
          secondaryClass,
          <>
            <IconPin size={18} />
            {t('openTeam.chooseArea')}
          </>,
        )}
      {asking && !open && (
        <div className="flex flex-col gap-3 border-t border-line pt-3" role="group" aria-labelledby="adultos">
          {!saved.level && <LevelChoice value={level} onChange={setLevel} />}
          <p id="adultos" className="m-0 text-base">
            {t('openTeam.adultQuestion', { team: saved.team })}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setAsking(false)}>
              {t('profilePage.cancel')}
            </SecondaryButton>
            <PrimaryButton
              type="button"
              disabled={!level}
              onClick={() => {
                setAsking(false)
                change({ open: true, adult: true })
              }}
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
          <Choice label={t('openTeam.radius')} value={maxKm} disabled={!online} onChange={(km) => change({ maxKm: km })} options={TEAM_BANDS.map((km) => ({ value: km, label: `${km} km` }))} />
          <DaysChoice label={t('openTeam.days')} value={days} disabled={!online} onChange={(next) => change({ days: next })} />
          {push !== 'on' && push !== 'checking' && <p className="m-0 text-sm text-warn-ink">{t('openTeam.needsPush')}</p>}
        </>
      )}
      {saved.area && (
        <div className="flex items-center gap-3 border-t border-line pt-3">
          <p className="m-0 min-w-0 flex-1 break-words text-base">
            {t('openTeam.area', { area: saved.area })}
            <span className="block text-sm text-muted">{t('openTeam.areaNote')}</span>
          </p>
          {area(`${textLinkClass} shrink-0`, t('openTeam.changeArea'))}
        </div>
      )}
      <p className="m-0 text-sm text-muted">{t('openTeam.privacy')}</p>
      {saved.area && (
        <button type="button" disabled={!online || forget.isPending} onClick={async () => (await ask(t('openTeam.confirmForget'), t('openTeam.forgetIt'))) && forget.mutate([])} className={`${quietLinkClass} -my-2 self-start`}>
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
  const field = useField(wrong && t('openTeam.phoneError'))
  const save = useMatchAction((api, phone: string | null) => api.savePhone(teamId, phone))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = parsePhone(typed)
    setWrong(!phone)
    if (phone) save.mutate([phone])
    else focusWrong(event.currentTarget)
  }

  return (
    <Panel aria-labelledby="numero">
      <div>
        <SectionTitle id="numero">{t('openTeam.phoneTitle')}</SectionTitle>
        <p className="m-0 mt-1 text-sm text-muted">{t('openTeam.phoneText')}</p>
      </div>
      <form onSubmit={submit} className="flex gap-2" noValidate>
        <TextInput type="tel" inputMode="tel" autoComplete="tel" aria-label={t('openTeam.phoneLabel')} {...field.input} placeholder={t('openTeam.phonePlaceholder')} maxLength={24} value={typed} onChange={(e) => setTyped(e.target.value)} className="min-w-0 flex-1" />
        <SecondaryButton type="submit" disabled={!online || save.isPending || !typed.trim() || (!!saved && parsePhone(typed) === saved)} className="!w-auto shrink-0">
          {t('openTeam.phoneSave')}
        </SecondaryButton>
      </form>
      {field.error}
      <ErrorNotice error={save.error} />
      {saved && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span role="status" className="text-sm text-soft">
            {t('openTeam.phoneSaved')}
          </span>
          <button type="button" disabled={!online || save.isPending} onClick={() => save.mutate([null])} className={`${quietLinkClass} -my-2`}>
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
        <SectionTitle id="bloqueadas">{t('openTeam.blocked')}</SectionTitle>
        <p className="m-0 mt-1 text-sm text-muted">{t('openTeam.blockedNote')}</p>
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-line border-t border-line p-0">
        {teams.map((x) => (
          <li key={x.id} className="flex min-h-14 items-center gap-3">
            <span className="min-w-0 flex-1 break-words text-base font-semibold">{x.name}</span>
            <button type="button" disabled={!online || unblock.isPending} onClick={() => unblock.mutate([x.id])} aria-label={t('openTeam.unblockTeam', { team: x.name })} className={`${quietLinkClass} shrink-0`}>
              {t('openTeam.unblock')}
            </button>
          </li>
        ))}
      </ul>
      <ErrorNotice error={unblock.error} />
    </Panel>
  )
}
