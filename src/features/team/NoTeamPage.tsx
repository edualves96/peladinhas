import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/app/profileContext'
import { List, Panel, RowArrow, rowClass, RowText, TabScreen, titleClass } from '@/components/bits'
import { focusWrong, useField } from '@/components/fields'
import { Logo, primaryClass, SecondaryButton, TextInput } from '@/components/ui'
import { challengeCodeIn } from '@/data/matches'
import { normaliseCode } from '@/data/teams'
import { tournamentInviteIn } from '@/data/tournaments'
import { useMatchSettings } from '@/data/queries'
import { GuestPayments } from '@/features/money/GuestPayments'
import { BellLink } from '@/features/notifications/BellLink'
import { PushPrompt, useAsksForPush } from '@/features/notifications/PushSettings'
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
  const field = useField(error && t('noTeam.codeError'))
  const push = useAsksForPush()

  function openInvite(event: FormEvent<HTMLFormElement>) {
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
    else focusWrong(event.currentTarget)
  }

  const header = (
    <header className="px-4 pb-2.5 pt-3.5">
      <div className="flex items-center justify-between lg:hidden">
        <Logo />
        {!IS_DEMO && <BellLink />}
      </div>
      <h1 className={`${titleClass} mt-4 lg:mt-0`}>{tab === 'home' ? t('home.hello', { name: profile.display_name }) : t(`nav.${tab}`)}</h1>
      <p className="m-0 mt-1 text-base text-muted">{t(tab === 'home' ? 'noTeam.intro' : tab === 'team' ? 'noTeam.introTeam' : 'noTeam.introMoney')}</p>
    </header>
  )

  return (
    <TabScreen header={header}>
      {tab === 'home' && <MyInvites />}
      {tab !== 'team' && <GuestPayments onlyOwed={tab === 'home'} />}
      {tab === 'home' && !IS_DEMO && <MyTournaments />}
      {tab === 'home' && !IS_DEMO && push.asks && <PushPrompt putAway={push.putAway} />}
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Panel aria-labelledby="create-team">
          <h2 id="create-team" className="m-0 text-base font-semibold">
            {t('noTeam.createTitle')}
          </h2>
          <p className="m-0 -mt-1 text-sm text-muted">{t(IS_DEMO ? 'noTeam.createTextDemo' : 'noTeam.createText')}</p>
          <Link to="/equipa/nova" className={`${primaryClass} mt-auto`}>
            {t('noTeam.create')}
          </Link>
        </Panel>
        <Panel aria-labelledby="join-team">
          <h2 id="join-team" className="m-0 text-base font-semibold">
            {t('noTeam.joinTitle')}
          </h2>
          <p className="m-0 -mt-1 text-sm text-muted">{t(IS_DEMO ? 'noTeam.joinTextDemo' : 'noTeam.joinText')}</p>
          <form onSubmit={openInvite} className="mt-auto flex flex-col gap-3" noValidate>
            <TextInput
              aria-label={t('noTeam.codeLabel')}
              placeholder={t('noTeam.codeLabel')}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              {...field.input}
            />
            {field.error}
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
    <List>
      <Link to="/perfil" className={rowClass}>
        <RowText title={t('noTeam.openTitle')}>{t('noTeam.openText')}</RowText>
        <RowArrow />
      </Link>
    </List>
  )
}
