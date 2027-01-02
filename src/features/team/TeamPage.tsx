import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { List, LoadingScreen, RowArrow, rowClass, RowText, Section, TabScreen, titleClass } from '@/components/bits'
import { IconLink, IconMinus, IconMore, IconPlus, IconShare } from '@/components/icons'
import { ErrorNotice } from '@/components/ErrorNotice'
import { primaryClass, quietLinkClass, secondaryClass, smallClass, textLinkClass } from '@/components/ui'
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
import { time, weekdayPlural } from '@/lib/format'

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
    return noTeam ? <NoTeamPage tab="team" /> : <LoadingScreen query={team} tab />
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

  const schedule = info.gameTime && `${weekdayPlural(info.gameTime).toLowerCase()} às ${time(info.gameTime)}`

  const header = (
    <header className="flex items-center gap-3 px-4 pb-2 pt-4">
      <div className="min-w-0 flex-1">
        <h1 className={titleClass}>{info.name}</h1>
        <p className="m-0 mt-1 break-words text-base text-muted">{[info.city, schedule, t('team.seatsCount', { count: members.length, max })].filter(Boolean).join(' · ')}</p>
      </div>
      {!IS_DEMO && <TeamSwitcher currentId={info.id} name={info.name} onlyIfSeveral />}
    </header>
  )

  async function renewLink() {
    if (!(await ask(t('team.confirmRenew'), t('team.renewIt'), { danger: false }))) return
    setCopied(false)
    renew.mutate([])
  }

  async function leaveTeam() {
    const question = alone && paidDays ? t('team.confirmClosePaid', { team: info.name, day: planDay(plan.lastDay!) }) : t(alone ? 'team.confirmClose' : 'team.confirmLeave', { team: info.name })
    if (await ask(question, t(alone ? 'team.close' : 'team.leaveIt'))) leave.mutate([], { onSuccess: () => void navigate({ to: '/', replace: true }) })
  }

  /** What's left on the options of a member after it's done: nothing. */
  async function change(question: string, action: string, run: () => void) {
    if (!(await ask(question, action))) return
    run()
    setOpen(null)
  }

  return (
    <TabScreen header={header}>
      <PlanNotice teamId={teamId} onlyPaused />
      {plan?.on && plan.isAdmin && members.length >= max && plan.packsAhead < MAX_PACKS && (
        <Link to="/plano/$teamId" params={{ teamId }} className={`${textLinkClass} -my-3 self-start`}>
          {t('plan.needPlaces')}
        </Link>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void share()} className={primaryClass}>
          <IconShare size={19} />
          {t('team.invite')}
        </button>
        <button type="button" onClick={() => void copy()} className={secondaryClass}>
          <IconLink />
          {copied ? t('team.copied') : t('team.copy')}
        </button>
      </div>
      {offline && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <ErrorNotice error={failed} />

      {IS_DEMO && canSimulateJoins && <SimulateJoins />}

      <PollsSection from="team" />

      {!IS_DEMO && <TeamResults teamId={teamId} isStaff={role.isStaff} />}

      {!IS_DEMO && role.isStaff && (
        <List>
          <Link to="/desafios/$teamId" params={{ teamId }} className={rowClass}>
            <RowText title={t('openTeam.title')}>{t('openTeam.linkText')}</RowText>
            <RowArrow />
          </Link>
        </List>
      )}

      <Section title={t('team.members')}>
        {canSeeScores && <p className="m-0 -mt-1 text-sm text-muted">{t(canEditScores ? 'team.scoreLegendCaptain' : 'team.scoreLegendAdmin')}</p>}
        <List as="ul">
          {members.map((m) => {
            const isOpen = open === m.id
            const canManage = role.isAdmin && !offline
            const hasOptions = canEditScores || (canManage && (!m.isCaptain || !m.isAdmin))
            const about = [m.position && t(`profile.positions.${m.position}`), m.isCaptain && t('common.captain'), m.isAdmin && t('common.admin')].filter(Boolean).join(' · ')
            return (
              <li key={m.id}>
                <div className={`flex min-h-14 items-center gap-2 py-1.5 pl-3.5 ${hasOptions ? 'pr-1.5' : 'pr-3.5'}`}>
                  <RowText title={m.isMe ? t('common.you') : m.name}>{about}</RowText>
                  {m.score !== undefined && (
                    <span className="font-display text-lg font-bold">
                      <span className="sr-only">{t('team.score')}: </span>
                      {m.score ?? '—'}
                    </span>
                  )}
                  {hasOptions && (
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : m.id)}
                      aria-label={t('team.options', { name: m.name })}
                      aria-expanded={isOpen}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <IconMore />
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div className="flex flex-col gap-3 px-3.5 pb-3.5 pt-1">
                    {canEditScores && (
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 break-words text-sm text-soft">{t('team.scoreOf', { name: m.isMe ? t('common.you') : m.name })}</span>
                        <button type="button" aria-label={t('team.decrease')} disabled={offline || (m.score ?? 5) <= 1} onClick={() => setRating.mutate({ memberId: m.id, score: (m.score ?? 5) - 1 })} className={`${smallClass} w-11 px-0!`}>
                          <IconMinus />
                        </button>
                        <span className="w-8 text-center font-display text-lg font-bold" aria-live="polite">
                          {m.score ?? '—'}
                        </span>
                        <button type="button" aria-label={t('team.increase')} disabled={offline || (m.score ?? 5) >= 10} onClick={() => setRating.mutate({ memberId: m.id, score: (m.score ?? 4) + 1 })} className={`${smallClass} w-11 px-0!`}>
                          <IconPlus />
                        </button>
                      </div>
                    )}
                    {canManage && (!m.isCaptain || !m.isAdmin) && (
                      <div className="flex flex-wrap gap-2">
                        {!m.isCaptain && (
                          <button
                            type="button"
                            onClick={() => {
                              makeCaptain.mutate([m.id])
                              setOpen(null)
                            }}
                            className={smallClass}
                          >
                            {t('team.makeCaptain')}
                          </button>
                        )}
                        {!m.isAdmin && (
                          <button type="button" onClick={() => void change(t('team.confirmAdmin', { name: m.name }), t('team.makeAdmin'), () => makeAdmin.mutate([m.id]))} className={smallClass}>
                            {t('team.makeAdmin')}
                          </button>
                        )}
                        {!m.isAdmin && (
                          <button type="button" onClick={() => void change(t('team.confirmRemove', { name: m.name }), t('team.remove'), () => remove.mutate([m.id]))} className={`${smallClass} text-danger!`}>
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
        </List>
      </Section>

      <div className="flex flex-col items-start">
        {canRenewInvite && !offline && (
          <button type="button" disabled={renew.isPending} onClick={() => void renewLink()} className={quietLinkClass}>
            {t('team.renew')}
          </button>
        )}
        {role.isAdmin && !alone ? (
          <p className="m-0 mt-2 text-sm text-muted">{t('team.leaveAdmin')}</p>
        ) : (
          <button type="button" disabled={offline || leave.isPending} onClick={() => void leaveTeam()} className={`${quietLinkClass} text-danger! hover:underline`}>
            {t(alone ? 'team.close' : 'team.leave')}
          </button>
        )}
      </div>
    </TabScreen>
  )
}
