import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, LoadingScreen, SectionLabel, SlotsBar, TabScreen } from '@/components/bits'
import { IconLink, IconMinus, IconMore, IconPlus, IconShare } from '@/components/icons'
import { useAction, useTeamData } from '@/data/queries'
import { initials, monthShort, time, weekdayPlural } from '@/lib/format'

/** Members, roles and the captain's player score. */
export function TeamPage() {
  const { t } = useTranslation()
  const team = useTeamData()
  const [open, setOpen] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const setRating = useAction((api, id: string, score: number) => api.setRating(id, score))
  const makeCaptain = useAction((api, id: string) => api.makeCaptain(id))
  const makeAdmin = useAction((api, id: string) => api.makeAdmin(id))
  const remove = useAction((api, id: string) => api.removeMember(id))
  const simulate = useAction((api) => api.simulateJoins())

  if (!team.data) return <LoadingScreen failed={team.isError} />
  const { team: info, role, members, canSeeScores, canEditScores, inviteCode, canSimulateJoins } = team.data
  const inviteUrl = `${window.location.origin}${import.meta.env.BASE_URL}convite/${inviteCode}`

  async function share() {
    const text = t('team.inviteText', { team: info.name })
    if (navigator.share) {
      await navigator.share({ title: t('app.name'), text, url: inviteUrl }).catch(() => undefined)
    } else {
      await copy()
    }
  }
  async function copy() {
    await navigator.clipboard?.writeText(inviteUrl).catch(() => undefined)
    setCopied(true)
  }

  const since = `${monthShort(info.createdAt).toLowerCase()} ${new Date(info.createdAt).getFullYear()}`
  const schedule = info.gameTime ? `${weekdayPlural(info.gameTime)} às ${time(info.gameTime)}` : ''

  const header = (
    <header className="flex items-center gap-3 px-4 pb-2.5 pt-4">
      <span className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-accent bg-surface-2 font-display text-lg font-bold text-accent">
        {initials(info.name)}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="m-0 font-display text-[28px] font-bold leading-none">{info.name}</h1>
        <div className="mt-1 text-[13px] text-muted">{[info.city, schedule, t('team.since', { since })].filter(Boolean).join(' · ')}</div>
      </div>
    </header>
  )

  return (
    <TabScreen header={header}>
      <section aria-labelledby="lug" className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface px-3.5 py-3">
        <div className="flex items-baseline justify-between">
          <SectionLabel id="lug">{t('team.seats')}</SectionLabel>
          <div>
            <span className="font-display text-[26px] font-bold">{members.length}</span>
            <span className="text-sm text-muted"> {t('team.seatsCount', { max: info.max })}</span>
          </div>
        </div>
        <SlotsBar filled={members.length} total={info.max} />
        <div className="text-xs leading-snug text-muted">{t('team.seatsNote')}</div>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void share()} className="flex h-[46px] items-center justify-center gap-2 rounded-[10px] bg-accent text-sm font-bold text-bg hover:bg-accent-hover">
          <IconShare size={19} />
          {t('team.invite')}
        </button>
        <button type="button" onClick={() => void copy()} className="flex h-[46px] items-center justify-center gap-2 rounded-[10px] border border-line bg-surface text-sm font-semibold hover:border-muted">
          <IconLink />
          {copied ? t('team.copied') : t('team.copy')}
        </button>
      </div>
      <div className="-mt-1 text-xs text-muted">{t('team.inviteHint')}</div>

      {canSimulateJoins && (
        <section aria-labelledby="fill" className="flex flex-col gap-2.5 rounded-[14px] border border-dashed border-accent bg-surface p-3.5">
          <h2 id="fill" className="m-0 text-[15px] font-bold">
            {t('team.simulateTitle')}
          </h2>
          <p className="m-0 text-[13px] leading-snug text-muted">{t('team.simulateText')}</p>
          <button
            type="button"
            disabled={simulate.isPending}
            onClick={() => simulate.mutate([])}
            className="h-11 rounded-[10px] border border-line bg-surface-2 px-3 text-sm font-semibold hover:border-muted disabled:opacity-50"
          >
            {t('team.simulate')}
          </button>
        </section>
      )}

      <section aria-labelledby="mem" className="flex flex-col">
        <div className="mb-1.5 flex items-baseline justify-between">
          <SectionLabel id="mem">{t('team.members')}</SectionLabel>
          <span className="text-xs text-muted">{t('team.oneCaptain')}</span>
        </div>
        {canSeeScores && <p className="mb-2 text-xs leading-snug text-muted">{t(canEditScores ? 'team.scoreLegendCaptain' : 'team.scoreLegendAdmin')}</p>}
        <ul className="m-0 list-none overflow-hidden rounded-[14px] border border-line bg-surface p-0">
          {members.map((m, i) => {
            const isOpen = open === m.id
            const canManage = role.isAdmin
            const hasOptions = canEditScores || (canManage && (!m.isCaptain || !m.isAdmin))
            return (
              <li key={m.id} className={i === 0 ? '' : 'border-t border-line'}>
                <div className="flex items-center gap-2.5 py-1.5 pl-3 pr-1.5">
                  <Avatar initials={m.initials} highlight={m.isMe} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{m.isMe ? t('common.you') : m.name}</div>
                    <div className="text-[11px] text-muted">{m.position ? t(`profile.positions.${m.position}`) : '—'}</div>
                  </div>
                  {m.isCaptain && <span className="rounded-[5px] bg-warn px-1.5 py-0.5 text-[11px] font-bold text-bg">{t('team.captainBadge')}</span>}
                  {m.isAdmin && <span className="rounded-[5px] border border-accent px-1.5 py-px text-[11px] font-bold text-accent">{t('common.admin')}</span>}
                  {m.score !== undefined && (
                    <span title={t('team.score')} className="flex h-[26px] min-w-[28px] items-center justify-center rounded-md bg-surface-2 px-1 font-display text-base font-bold text-ink">
                      {m.score ?? '—'}
                    </span>
                  )}
                  {hasOptions ? (
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : m.id)}
                      aria-label={t('team.options', { name: m.name })}
                      aria-expanded={isOpen}
                      className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <IconMore />
                    </button>
                  ) : (
                    <span className="w-10" />
                  )}
                </div>
                {isOpen && (
                  <div className="flex flex-col gap-2.5 pb-3 pl-[54px] pr-3">
                    {canEditScores && (
                      <div className="flex items-center gap-2">
                        <span className="flex-1 text-xs font-semibold text-soft">{t('team.scoreOf', { name: m.isMe ? t('common.you') : m.name })}</span>
                        <button
                          type="button"
                          aria-label={t('team.decrease')}
                          disabled={(m.score ?? 5) <= 1}
                          onClick={() => setRating.mutate([m.id, (m.score ?? 5) - 1])}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink disabled:opacity-40"
                        >
                          <IconMinus />
                        </button>
                        <span className="w-7 text-center font-display text-xl font-bold" aria-live="polite">
                          {m.score ?? '—'}
                        </span>
                        <button
                          type="button"
                          aria-label={t('team.increase')}
                          disabled={(m.score ?? 5) >= 10}
                          onClick={() => setRating.mutate([m.id, (m.score ?? 4) + 1])}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink disabled:opacity-40"
                        >
                          <IconPlus />
                        </button>
                      </div>
                    )}
                    {canManage && (
                      <div className="flex flex-wrap gap-1.5">
                        {!m.isCaptain && (
                          <button
                            type="button"
                            onClick={() => {
                              makeCaptain.mutate([m.id])
                              setOpen(null)
                            }}
                            className="h-[34px] rounded-lg border border-warn px-2.5 text-xs font-semibold text-warn"
                          >
                            {t('team.makeCaptain')}
                          </button>
                        )}
                        {!m.isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(t('team.confirmAdmin', { name: m.name }))) {
                                makeAdmin.mutate([m.id])
                                setOpen(null)
                              }
                            }}
                            className="h-[34px] rounded-lg border border-line px-2.5 text-xs font-semibold"
                          >
                            {t('team.makeAdmin')}
                          </button>
                        )}
                        {!m.isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(t('team.confirmRemove', { name: m.name }))) {
                                remove.mutate([m.id])
                                setOpen(null)
                              }
                            }}
                            className="h-[34px] rounded-lg border border-[#4a2a27] px-2.5 text-xs font-semibold text-danger"
                          >
                            {t('team.remove')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </TabScreen>
  )
}
