import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/app/profileContext'
import { Panel, TabScreen } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { ErrorText, Logo, SecondaryButton, TextInput } from '@/components/ui'
import { challengeCodeIn } from '@/data/matches'
import { normaliseCode } from '@/data/teams'
import { tournamentInviteIn } from '@/data/tournaments'
import { useMatchSettings } from '@/data/queries'
import { GuestPayments } from '@/features/money/GuestPayments'
import { BellLink } from '@/features/notifications/BellLink'
import { PushPrompt } from '@/features/notifications/PushSettings'
import { MyInvites } from '@/features/players/MyInvites'
import { MyTournaments, TournamentsLink } from '@/features/tournament/MyTournaments'
import { IS_DEMO } from '@/lib/demoMode'

/** Início, Equipa and Pagamentos before having a team: create one, or join with an invite. */
export function NoTeamPage({ tab }: { tab: 'home' | 'team' | 'money' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const profile = useCurrentProfile()
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)

  function openInvite(event: FormEvent) {
    event.preventDefault()
    // Someone may paste another team's challenge here.
    const challenge = IS_DEMO ? null : challengeCodeIn(code)
    if (challenge) return void navigate({ to: '/desafio/$code', params: { code: challenge } })
    // Or a tournament's invite.
    const tournament = IS_DEMO ? null : tournamentInviteIn(code)
    if (tournament) return void navigate({ to: '/torneio/equipa/$code', params: { code: tournament } })
    const clean = normaliseCode(code)
    setError(!clean)
    if (clean) void navigate({ to: '/convite/$code', params: { code: clean } })
  }

  const header = (
    <header className="px-4 pb-2.5 pt-3.5">
      <div className="flex items-center justify-between lg:hidden">
        <Logo />
        {!IS_DEMO && <BellLink />}
      </div>
      <h1 className="m-0 mt-4 font-display text-[34px] font-bold leading-none lg:mt-0">{tab === 'home' ? t('home.hello', { name: profile.display_name }) : t(`nav.${tab}`)}</h1>
      <p className="m-0 mt-2 text-sm text-muted">{t(tab === 'home' ? 'noTeam.intro' : tab === 'team' ? 'noTeam.introTeam' : 'noTeam.introMoney')}</p>
    </header>
  )

  return (
    <TabScreen header={header}>
      {tab === 'home' && <MyInvites />}
      {tab !== 'team' && <GuestPayments onlyOwed={tab === 'home'} />}
      {tab === 'home' && !IS_DEMO && <MyTournaments />}
      {tab === 'home' && !IS_DEMO && <PushPrompt />}
      <div className="grid gap-3 lg:grid-cols-2 lg:gap-5">
        <Panel aria-labelledby="create-team">
          <h2 id="create-team" className="m-0 text-base font-bold">
            {t('noTeam.createTitle')}
          </h2>
          <p className="m-0 text-[13px] leading-snug text-muted">{t(IS_DEMO ? 'noTeam.createTextDemo' : 'noTeam.createText')}</p>
          <Link to="/equipa/nova" className="mt-auto flex h-12 items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover">
            {t('noTeam.create')}
          </Link>
        </Panel>
        <Panel aria-labelledby="join-team">
          <h2 id="join-team" className="m-0 text-base font-bold">
            {t('noTeam.joinTitle')}
          </h2>
          <p className="m-0 text-[13px] leading-snug text-muted">{t(IS_DEMO ? 'noTeam.joinTextDemo' : 'noTeam.joinText')}</p>
          <form onSubmit={openInvite} className="mt-auto flex flex-col gap-2.5" noValidate>
            <TextInput
              aria-label={t('noTeam.codeLabel')}
              placeholder={t('noTeam.codeLabel')}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
            />
            {error && <ErrorText>{t('noTeam.codeError')}</ErrorText>}
            <SecondaryButton type="submit">{t('noTeam.openInvite')}</SecondaryButton>
          </form>
        </Panel>
      </div>
      {tab === 'home' && <OpenHint />}
      {tab === 'home' && !IS_DEMO && <TournamentsLink />}
    </TabScreen>
  )
}

/** Nobody needs a team to play: teams nearby can invite whoever is "Aberto para jogo". */
function OpenHint() {
  const { t } = useTranslation()
  const settings = useMatchSettings()
  if (settings.data === undefined || settings.data?.open) return null
  return (
    <Link to="/perfil" className="flex items-center gap-3 rounded-[14px] border border-line bg-surface p-3.5 hover:border-muted">
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold">{t('noTeam.openTitle')}</span>
        <span className="mt-1 block text-[13px] leading-snug text-muted">{t('noTeam.openText')}</span>
      </span>
      <IconChevron className="shrink-0 text-muted" />
    </Link>
  )
}
