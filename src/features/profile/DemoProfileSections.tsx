import { useTranslation } from 'react-i18next'
import { IconPin } from '@/components/icons'
import { useAction, useProfileExtras } from '@/data/queries'
import { DAYS_MONDAY_FIRST } from '@/lib/format'

const RADII = [2, 5, 10] as const

/** Demo only for now: the player's numbers, and "Aberto para jogo" (M6 in the real app). */
export function DemoProfileSections() {
  const { t } = useTranslation()
  const extras = useProfileExtras()
  const savePrefs = useAction((api, change: Parameters<typeof api.savePrefs>[0]) => api.savePrefs(change))
  if (!extras.data) return null
  const { prefs, stats } = extras.data
  const open = prefs?.open_for_match ?? false
  const chip = (on: boolean) => (on ? 'border-accent bg-accent text-bg' : 'border-line bg-surface-2 text-ink hover:border-muted')

  return (
    <>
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
    </>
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
