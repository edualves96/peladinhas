import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, LoadingScreen, SectionLabel, SlotsBar, TabScreen } from '@/components/bits'
import { IconChevron, IconLink, IconMinus, IconMore, IconPlus, IconShare } from '@/components/icons'
import { ErrorNotice } from '@/components/ErrorNotice'
import { MAX_PACKS, planState } from '@/data/plan'
import { useMyTeams, useSetRating, useTeamAction, useTeamData, useTeamPlan } from '@/data/queries'
import { RefusedError } from '@/data/teams'
import { TeamResults } from '@/features/match/PlayedMatches'
import { PlanNotice } from '@/features/plan/PlanNotice'
import { planDay } from '@/features/plan/text'
import { PollsSection } from '@/features/polls/PollsSection'
import { IS_DEMO } from '@/lib/demoMode'
import { shareLink } from '@/lib/share'
import { useOnline } from '@/lib/useOnline'
import { NoTeamPage } from './NoTeamPage'
import { SimulateJoins } from './SimulateJoins'
import { TeamSwitcher } from './TeamSwitcher'
import { initials, monthShort, time, weekdayPlural, year } from '@/lib/format'

/** Polls, members, roles and the captain's player score. Without a team, how to get one. */
export function TeamPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const team = useTeamData()
  const mine = useMyTeams()
  const [open, setOpen] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const teamId = team.data?.team.id ?? ''
  const { data: plan } = useTeamPlan(teamId)
  const setRating = useSetRating(teamId)
  const makeCaptain = useTeamAction((api, id: string) => api.makeCaptain(teamId, id))
  const makeAdmin = useTeamAction((api, id: string) => api.makeAdmin(teamId, id))
  const remove = useTeamAction((api, id: string) => api.removeMember(teamId, id))
  const renew = useTeamAction((api) => api.renewInvite(teamId))
  const leave = useTeamAction((api) => api.leaveTeam(teamId))
  // Changing a team needs the server. The demo keeps everything on the device.
  const online = useOnline()
  const offline = !IS_DEMO && !online

  if (!team.data) {
    const noTeam = mine.data?.length === 0 || (team.error instanceof RefusedError && team.error.code === 'no_team')
    return noTeam ? <NoTeamPage tab="team" /> : <LoadingScreen query={team} />
  }
  const { team: info, role, members, canSeeScores, canEditScores, inviteCode, canRenewInvite, canSimulateJoins } = team.data
  const inviteUrl = `${window.location.origin}${import.meta.env.BASE_URL}convite/${inviteCode}`

  const failed = setRating.error ?? makeCaptain.error ?? makeAdmin.error ?? remove.error ?? renew.error ?? leave.error
  const alone = members.length === 1
  const max = plan?.places ?? info.max
  const paidDays = !!plan && planState(plan) === 'paid'

  const share = () => shareLink(t('app.name'), t('team.inviteText', { team: info.name }), inviteUrl)
  async function copy() {
    await navigator.clipboard?.writeText(inviteUrl).catch(() => undefined)
    setCopied(true)
  }

  const since = `${monthShort(info.createdAt).toLowerCase()} ${year(info.createdAt)}`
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
      {!IS_DEMO && <TeamSwitcher currentId={info.id} name={info.name} onlyIfSeveral />}
    </header>
  )

  return (
    <TabScreen header={header}>
      <PlanNotice teamId={teamId} onlyPaused />
      <section aria-labelledby="lug" className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface px-3.5 py-3">
        <div className="flex items-baseline justify-between">
          <SectionLabel id="lug">{t('team.seats')}</SectionLabel>
          <div>
            <span className="font-display text-[26px] font-bold">{members.length}</span>
            <span className="text-sm text-muted"> {t('team.seatsCount', { max })}</span>
          </div>
        </div>
        <SlotsBar filled={members.length} total={max} />
        <div className="text-xs leading-snug text-muted">{t('team.seatsNote')}</div>
        {plan?.on && plan.isAdmin && members.length >= max && plan.packsAhead < MAX_PACKS && (
          <Link to="/plano/$teamId" params={{ teamId }} className="self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
            {t('plan.needPlaces')}
          </Link>
        )}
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
      <div className="-mt-1 flex items-center justify-between gap-3 text-xs text-muted">
        <span>{t('team.inviteHint')}</span>
        {canRenewInvite && !offline && (
          <button
            type="button"
            disabled={renew.isPending}
            onClick={() => {
              if (!window.confirm(t('team.confirmRenew'))) return
              setCopied(false)
              renew.mutate([])
            }}
            className="shrink-0 font-semibold text-soft underline-offset-4 hover:text-ink hover:underline"
          >
            {t('team.renew')}
          </button>
        )}
      </div>
      {offline && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={failed} />

      {!IS_DEMO && role.isStaff && (
        <Link to="/desafios/$teamId" params={{ teamId }} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 hover:border-muted">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{t('openTeam.title')}</span>
            <span className="mt-0.5 block text-xs text-muted">{t('openTeam.linkText')}</span>
          </span>
          <IconChevron className="shrink-0 text-muted" />
        </Link>
      )}

      {IS_DEMO && canSimulateJoins && <SimulateJoins />}

      <PollsSection from="team" />

      {!IS_DEMO && <TeamResults teamId={teamId} isStaff={role.isStaff} />}

      <section aria-labelledby="mem" className="flex flex-col">
        <div className="mb-1.5 flex items-baseline justify-between">
          <SectionLabel id="mem">{t('team.members')}</SectionLabel>
          <span className="text-xs text-muted">{t('team.oneCaptain')}</span>
        </div>
        {canSeeScores && <p className="mb-2 text-xs leading-snug text-muted">{t(canEditScores ? 'team.scoreLegendCaptain' : 'team.scoreLegendAdmin')}</p>}
        <ul className="m-0 list-none overflow-hidden rounded-[14px] border border-line bg-surface p-0">
          {members.map((m, i) => {
            const isOpen = open === m.id
            const canManage = role.isAdmin && !offline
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
                          disabled={offline || (m.score ?? 5) <= 1}
                          onClick={() => setRating.mutate({ memberId: m.id, score: (m.score ?? 5) - 1 })}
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
                          disabled={offline || (m.score ?? 5) >= 10}
                          onClick={() => setRating.mutate({ memberId: m.id, score: (m.score ?? 4) + 1 })}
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

      <div className="mt-2 flex flex-col items-center gap-1.5 text-center">
        {role.isAdmin && !alone ? (
          <p className="m-0 text-xs text-muted">{t('team.leaveAdmin')}</p>
        ) : (
          <button
            type="button"
            disabled={offline || leave.isPending}
            onClick={() => {
              if (window.confirm(alone && paidDays ? t('team.confirmClosePaid', { team: info.name, day: planDay(plan.lastDay!) }) : t(alone ? 'team.confirmClose' : 'team.confirmLeave', { team: info.name }))) leave.mutate([], { onSuccess: () => void navigate({ to: '/', replace: true }) })
            }}
            className="h-11 px-4 text-[13px] font-semibold text-danger hover:underline disabled:opacity-50"
          >
            {t(alone ? 'team.close' : 'team.leave')}
          </button>
        )}
      </div>
    </TabScreen>
  )
}
