import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { PrimaryButton, SecondaryButton, Switch } from '@/components/ui'
import { BANDS, type MatchSettingsInput, type MatchSettingsVM } from '@/data/players'
import { useMatchSettings, usePlayersAction, useSaveMatchSettings } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { DAYS_MONDAY_FIRST } from '@/lib/format'
import { usePushState } from '@/lib/push'
import { useOnline } from '@/lib/useOnline'

const smallLink = 'text-[13px] font-semibold text-accent hover:text-accent-hover'

/** "Aberto para jogo": teams nearby can invite this person when they're short of players. Off until they choose. */
export function OpenForMatch() {
  const { t } = useTranslation()
  const settings = useMatchSettings()
  if (settings.data === undefined) return null
  const saved = settings.data
  const open = saved?.open ?? false
  return (
    <section aria-labelledby="aberto" className={`flex flex-col gap-3 rounded-[14px] border bg-surface p-3.5 ${open ? 'border-accent' : 'border-line'}`}>
      {saved ? (
        <Settings saved={saved} />
      ) : (
        <>
          <Heading />
          <Link to="/perfil/zona" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 text-[15px] font-semibold hover:border-muted">
            <IconPin size={18} />
            {t('openForMatch.chooseArea')}
          </Link>
        </>
      )}
    </section>
  )
}

function Heading() {
  const { t } = useTranslation()
  return (
    <div className="min-w-0 flex-1">
      <h2 id="aberto" className="m-0 text-base font-bold">
        {t('openForMatch.title')}
      </h2>
      <p className="m-0 mt-1 text-xs leading-snug text-muted">{t('openForMatch.text')}</p>
    </div>
  )
}

function Settings({ saved }: { saved: MatchSettingsVM }) {
  const { t } = useTranslation()
  const online = useOnline() || IS_DEMO
  const push = usePushState()
  const save = useSaveMatchSettings()
  const forget = usePlayersAction((api) => api.forgetArea())
  const [asking, setAsking] = useState(false)
  const { open, maxKm, days, adult } = saved
  const change = (next: Partial<MatchSettingsInput>) => save.mutate({ open, maxKm, days, adult: false, ...next })
  const chip = (on: boolean) => `h-[38px] border font-semibold disabled:opacity-50 ${on ? 'border-accent bg-accent text-bg' : 'border-line bg-surface-2 text-ink hover:border-muted'}`

  function toggle(on: boolean) {
    if (on && !adult) setAsking(true)
    else change({ open: on })
  }

  function confirmAdult() {
    setAsking(false)
    change({ open: true, adult: true })
  }

  return (
    <>
      <div className="flex items-center gap-3">
        <Heading />
        <Switch on={open} onChange={toggle} disabled={!online} labelledBy="aberto" />
      </div>
      {asking && (
        <div className="flex flex-col gap-2.5 rounded-[10px] bg-surface-2 p-3" role="group" aria-labelledby="adulto">
          <p id="adulto" className="m-0 text-sm leading-snug">
            {t('openForMatch.adultQuestion')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setAsking(false)} className="!h-11">
              {t('profilePage.cancel')}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={confirmAdult} className="!h-11">
              {t('openForMatch.adultYes')}
            </PrimaryButton>
          </div>
        </div>
      )}
      {open && (
        <>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-soft">{t('openForMatch.radius')}</div>
            <div role="group" aria-label={t('openForMatch.radiusLabel')} className="flex gap-1.5">
              {BANDS.map((km) => (
                <button key={km} type="button" disabled={!online} aria-pressed={maxKm === km} onClick={() => change({ maxKm: km })} className={`flex-1 rounded-full text-[13px] ${chip(maxKm === km)}`}>
                  {km} km
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-soft">{t('openForMatch.days')}</div>
            <div role="group" aria-label={t('openForMatch.daysLabel')} className="grid grid-cols-7 gap-1">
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
          {!IS_DEMO && push !== 'on' && push !== 'checking' && <p className="m-0 text-[13px] leading-snug text-warn-ink">{t('openForMatch.needsPush')}</p>}
        </>
      )}
      <div className="flex items-center gap-2.5 rounded-[10px] bg-surface-2 px-3 py-2.5">
        <IconPin className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1 break-words text-[13px]">
          {t('openForMatch.area', { area: saved.area })}
          <div className="mt-0.5 text-[11px] text-muted">{t('openForMatch.areaNote')}</div>
        </div>
        <Link to="/perfil/zona" className={`shrink-0 py-2 ${smallLink}`}>
          {t('openForMatch.changeArea')}
        </Link>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">{t('openForMatch.privacy')}</p>
      {!IS_DEMO && (
        <button
          type="button"
          disabled={!online || forget.isPending}
          onClick={() => window.confirm(t('openForMatch.confirmForget')) && forget.mutate([])}
          className="h-9 self-start text-[13px] font-semibold text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50"
        >
          {t('openForMatch.forget')}
        </button>
      )}
      <ErrorNotice error={save.error ?? forget.error} />
    </>
  )
}
