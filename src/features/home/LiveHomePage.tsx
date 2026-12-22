import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/app/profileContext'
import { LoadingScreen, Panel, SlotsBar, TabScreen } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { InstallButton } from '@/components/InstallButton'
import { Logo } from '@/components/ui'
import { useMyTeams, useTeamData } from '@/data/queries'
import { NoTeamPage } from '@/features/team/NoTeamPage'
import { TeamSwitcher } from '@/features/team/TeamSwitcher'

/** Início in the real app, for now: your team, and what's coming. Games arrive in M2. */
export function LiveHomePage() {
  const teams = useMyTeams()
  if (!teams.data) return <LoadingScreen query={teams} />
  return teams.data.length === 0 ? <NoTeamPage /> : <WithTeam />
}

function WithTeam() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const team = useTeamData()
  if (!team.data) return <LoadingScreen query={team} />
  const { team: info, members } = team.data

  const header = (
    <header className="flex items-center justify-between gap-3 px-4 pb-2.5 pt-3.5">
      <span className="lg:hidden">
        <Logo />
      </span>
      <span className="hidden font-display text-[32px] font-bold leading-none lg:block">{t('nav.home')}</span>
      <TeamSwitcher currentId={info.id} name={info.name} />
    </header>
  )

  return (
    <TabScreen header={header}>
      <h1 className="m-0 mt-1 font-display text-[34px] font-bold leading-none">{t('home.hello', { name: profile.display_name })}</h1>
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-5">
        <Panel aria-labelledby="my-team">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="my-team" className="m-0 min-w-0 truncate text-base font-bold">
              {info.name}
            </h2>
            <span className="shrink-0 text-[13px] text-muted">{t('invite.members', { count: members.length, max: info.max })}</span>
          </div>
          <SlotsBar filled={members.length} total={info.max} />
          <p className="m-0 text-[13px] leading-snug text-muted">{members.length < 10 ? t('liveHome.fewPlayers') : t('liveHome.enoughPlayers')}</p>
          <Link to="/equipa" className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-surface-2 text-sm font-semibold hover:bg-line">
            {members.length < 10 ? t('liveHome.invite') : t('liveHome.seeTeam')}
            <IconChevron />
          </Link>
        </Panel>
        <Panel aria-labelledby="soon">
          <h2 id="soon" className="m-0 text-base font-bold">
            {t('liveHome.soonTitle')}
          </h2>
          <p className="m-0 text-[13px] leading-snug text-muted">{t('liveHome.soonText')}</p>
        </Panel>
      </div>
      <div className="lg:hidden">
        <InstallButton variant="card" />
      </div>
    </TabScreen>
  )
}
