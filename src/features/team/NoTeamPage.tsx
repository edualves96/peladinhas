import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentProfile } from '@/app/profileContext'
import { Panel, TabScreen } from '@/components/bits'
import { ErrorText, Logo, SecondaryButton, TextInput } from '@/components/ui'
import { normaliseCode } from '@/data/teams'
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
    const clean = normaliseCode(code)
    setError(!clean)
    if (clean) void navigate({ to: '/convite/$code', params: { code: clean } })
  }

  const header = (
    <header className="px-4 pb-2.5 pt-3.5">
      <span className="lg:hidden">
        <Logo />
      </span>
      <h1 className="m-0 mt-4 font-display text-[34px] font-bold leading-none lg:mt-0">{tab === 'home' ? t('home.hello', { name: profile.display_name }) : t(`nav.${tab}`)}</h1>
      <p className="m-0 mt-2 text-sm text-muted">{t(tab === 'home' ? 'noTeam.intro' : tab === 'team' ? 'noTeam.introTeam' : 'noTeam.introMoney')}</p>
    </header>
  )

  return (
    <TabScreen header={header}>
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
    </TabScreen>
  )
}
