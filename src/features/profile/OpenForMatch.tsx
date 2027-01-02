import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { Panel, SectionTitle } from '@/components/bits'
import { Choice, DaysChoice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconPin } from '@/components/icons'
import { PrimaryButton, quietLinkClass, SecondaryButton, secondaryClass, Switch, textLinkClass } from '@/components/ui'
import { BANDS, type MatchSettingsInput, type MatchSettingsVM } from '@/data/players'
import { useMatchSettings, usePlayersAction, useSaveMatchSettings } from '@/data/queries'
import { IS_DEMO } from '@/lib/demoMode'
import { usePushState } from '@/lib/push'
import { useOnline } from '@/lib/useOnline'

/** "Aberto para jogo": teams nearby can invite this person when they're short of players. Off until they choose. */
export function OpenForMatch() {
  const { t } = useTranslation()
  const settings = useMatchSettings()
  if (settings.data === undefined) return null
  const saved = settings.data
  return (
    <Panel aria-labelledby="aberto">
      {saved ? (
        <Settings saved={saved} />
      ) : (
        <>
          <Heading />
          <Link to="/perfil/zona" className={secondaryClass}>
            <IconPin size={18} />
            {t('openForMatch.chooseArea')}
          </Link>
        </>
      )}
    </Panel>
  )
}

function Heading() {
  const { t } = useTranslation()
  return (
    <div className="min-w-0 flex-1">
      <SectionTitle id="aberto">{t('openForMatch.title')}</SectionTitle>
      <p className="m-0 mt-1 text-sm text-muted">{t('openForMatch.text')}</p>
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
        <div className="flex flex-col gap-3 border-t border-line pt-3" role="group" aria-labelledby="adulto">
          <p id="adulto" className="m-0 text-base">
            {t('openForMatch.adultQuestion')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setAsking(false)}>
              {t('profilePage.cancel')}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={confirmAdult}>
              {t('openForMatch.adultYes')}
            </PrimaryButton>
          </div>
        </div>
      )}
      {open && (
        <>
          <Choice label={t('openForMatch.radius')} value={maxKm} disabled={!online} onChange={(km) => change({ maxKm: km })} options={BANDS.map((km) => ({ value: km, label: `${km} km` }))} />
          <DaysChoice label={t('openForMatch.days')} value={days} disabled={!online} onChange={(next) => change({ days: next })} />
          {!IS_DEMO && push !== 'on' && push !== 'checking' && <p className="m-0 text-sm text-warn-ink">{t('openForMatch.needsPush')}</p>}
        </>
      )}
      <div className="flex items-center gap-3 border-t border-line pt-3">
        <p className="m-0 min-w-0 flex-1 break-words text-base">
          {t('openForMatch.area', { area: saved.area })}
          <span className="block text-sm text-muted">{t('openForMatch.areaNote')}</span>
        </p>
        <Link to="/perfil/zona" className={`${textLinkClass} shrink-0`}>
          {t('openForMatch.changeArea')}
        </Link>
      </div>
      <p className="m-0 text-sm text-muted">{t('openForMatch.privacy')}</p>
      {!IS_DEMO && (
        <button
          type="button"
          disabled={!online || forget.isPending}
          onClick={async () => (await ask(t('openForMatch.confirmForget'), t('openTeam.forgetIt'))) && forget.mutate([])}
          className={`${quietLinkClass} -my-2 self-start`}
        >
          {t('openForMatch.forget')}
        </button>
      )}
      <ErrorNotice error={save.error ?? forget.error} />
    </>
  )
}
