import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Notice } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Logo, PrimaryButton, SecondaryButton } from '@/components/ui'
import { useInvite, useMyTeams, useSwitchTeam, useTeamAction } from '@/data/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { IS_DEMO } from '@/lib/demoMode'
import { time, weekdayPlural } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

/** What someone sees when they open a team's invite link, after logging in. */
export function InvitePage({ code }: { code: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { signOut } = useAuth()
  const invite = useInvite(code)
  const join = useTeamAction((api) => api.joinByCode(code))
  const switchTeam = useSwitchTeam()
  // Kept up to date from here, so Início already knows about the new team when it opens.
  useMyTeams()
  const online = useOnline() || IS_DEMO

  function accept() {
    join.mutate([], {
      onSuccess: (teamId) => {
        switchTeam(teamId)
        void navigate({ to: '/', replace: true })
      },
    })
  }

  if (!invite.data) return <LoadingScreen query={invite} />
  const i = invite.data
  const goHome = (
    <Link to="/" className="flex h-12 items-center justify-center rounded-xl border border-line bg-surface text-[15px] font-semibold hover:bg-surface-2">
      {t('notFound.back')}
    </Link>
  )

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 py-10">
      <div className="flex justify-center">
        <Logo size={36} />
      </div>
      {!i.found ? (
        <>
          <Notice tone="warn">{t(IS_DEMO ? 'invite.notFoundDemo' : 'invite.notFound')}</Notice>
          {goHome}
        </>
      ) : (
        <>
          <section aria-labelledby="invite-team" className="rounded-[14px] border border-line bg-surface p-5 text-center">
            <p className="m-0 text-sm text-muted">{t('invite.from', { name: i.invitedBy })}</p>
            <h1 id="invite-team" className="m-0 mt-1.5 font-display text-4xl font-bold leading-none">
              {i.team.name}
            </h1>
            <p className="m-0 mt-2.5 text-sm text-soft">
              {[i.team.city, i.gameTime && `${weekdayPlural(i.gameTime)} às ${time(i.gameTime)}`, t('invite.members', { count: i.members, max: i.team.max })].filter(Boolean).join(' · ')}
            </p>
          </section>
          {i.alreadyIn ? (
            <>
              <Notice>{t('invite.alreadyIn')}</Notice>
              {goHome}
              {/* Demo: signing out keeps this address, so the invite is waiting after the new account is made. */}
              {IS_DEMO && (
                <SecondaryButton type="button" onClick={() => void signOut()}>
                  {t('invite.otherAccount')}
                </SecondaryButton>
              )}
            </>
          ) : i.otherTeam ? (
            <>
              <Notice tone="warn">{t('invite.otherTeam', { team: i.otherTeam })}</Notice>
              {goHome}
            </>
          ) : i.full ? (
            <>
              <Notice tone="warn">{t('invite.full')}</Notice>
              {goHome}
            </>
          ) : (
            <>
              <ErrorNotice error={join.error} />
              {!online && <p className="m-0 text-center text-sm text-warn-ink">{t('offline.needed')}</p>}
              <PrimaryButton type="button" disabled={join.isPending || !online} onClick={accept}>
                {t('invite.join')}
              </PrimaryButton>
              {goHome}
            </>
          )}
        </>
      )}
    </main>
  )
}
