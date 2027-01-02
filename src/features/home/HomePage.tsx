import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, LoadingScreen, Panel, RowArrow, rowClass, RowDay, RowText, Section, TabScreen, titleClass, Todo } from '@/components/bits'
import { IconPlus } from '@/components/icons'
import { InstallButton } from '@/components/InstallButton'
import { Logo, primaryClass, secondaryClass, textLinkClass } from '@/components/ui'
import { answering, myStatus, tally, type GameVM } from '@/data/games'
import { isGamePaused } from '@/data/plan'
import { useGames, useMyTeams, useTeamData, useTeamPlan } from '@/data/queries'
import { AnswerPanel } from '@/features/game/AnswerPanel'
import { GuestPayments } from '@/features/money/GuestPayments'
import { against } from '@/features/match/against'
import { MyChallenges } from '@/features/match/MyChallenges'
import { LatestScore, MatchesToClose } from '@/features/match/PlayedMatches'
import { MoneyCard } from '@/features/money/PaymentsPage'
import { BellLink } from '@/features/notifications/BellLink'
import { PushPrompt, useAsksForPush } from '@/features/notifications/PushSettings'
import { PlanNotice } from '@/features/plan/PlanNotice'
import { MyInvites } from '@/features/players/MyInvites'
import { PollsSection } from '@/features/polls/PollsSection'
import { NoTeamPage } from '@/features/team/NoTeamPage'
import { TeamSwitcher } from '@/features/team/TeamSwitcher'
import { MyTournaments } from '@/features/tournament/MyTournaments'
import { dayLine } from '@/features/tournament/text'
import { IS_DEMO } from '@/lib/demoMode'
import { dayOfMonth, euros, longDate, time, weekdayShort } from '@/lib/format'
import { useInstallMode } from '@/lib/install'

/** Início: what's waiting for me, the next game and my answer, and then what comes after it, payments, polls and tournaments. */
export function HomePage() {
  const teams = useMyTeams()
  if (!teams.data) return <LoadingScreen query={teams} tab />
  return teams.data.length === 0 ? <NoTeamPage tab="home" /> : <WithTeam />
}

function WithTeam() {
  const { t } = useTranslation()
  const games = useGames()
  if (!games.data) return <LoadingScreen query={games} tab />
  const { team, role } = games.data
  // A match that my team has closed makes room for the next one. It's under "Resultados" from then on.
  const list = games.data.games.filter((g) => answering(g) !== 'over')
  const next = list.find((g) => g.kind === 'game' && !g.cancelled) ?? list.find((g) => !g.cancelled)
  const later = list.filter((g) => g !== next).slice(0, 5)

  const header = (
    <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
      <span className="lg:hidden">
        <Logo />
      </span>
      <h1 className={`sr-only lg:not-sr-only ${titleClass}`}>{t('nav.home')}</h1>
      <div className="flex min-w-0 items-center gap-1">
        <TeamSwitcher currentId={team.id} name={team.name} />
        {!IS_DEMO && <BellLink />}
      </div>
    </header>
  )

  return (
    <TabScreen header={header}>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          <PlanNotice teamId={team.id} />
          {!IS_DEMO && <MyChallenges />}
          <MyInvites />
          {!IS_DEMO && <MatchesToClose teamId={team.id} isStaff={role.isStaff} />}
          {next ? (
            <NextGame game={next} teamId={team.id} isStaff={role.isStaff} />
          ) : (
            <Panel as="div">
              <p className="m-0 text-sm text-soft">{t(role.isStaff ? 'teamHome.noGames' : 'teamHome.noGamesMember')}</p>
              {role.isStaff && (
                <Link to="/jogo/novo" className={primaryClass}>
                  <IconPlus size={18} />
                  {t('teamHome.schedule')}
                </Link>
              )}
            </Panel>
          )}
          <MoneyCard />
          <GuestPayments onlyOwed />
          <OneRequest />
        </div>
        <div className="flex flex-col gap-4">
          {(later.length > 0 || (role.isStaff && next)) && (
            <Section
              title={t('teamHome.upNext')}
              action={
                role.isStaff && (
                  <Link to="/jogo/novo" className={textLinkClass}>
                    <IconPlus size={16} />
                    {t('teamHome.schedule')}
                  </Link>
                )
              }
            >
              {later.length > 0 && (
                <List>
                  {later.map((g) => (
                    <LaterGame key={g.id} game={g} />
                  ))}
                </List>
              )}
            </Section>
          )}
          <PollsSection />
          {!IS_DEMO && <MyTournaments />}
          {!IS_DEMO && <LatestScore teamId={team.id} isStaff={role.isStaff} />}
        </div>
      </div>
    </TabScreen>
  )
}

/** The next game and my answer. Its top opens the game. */
function NextGame({ game, teamId, isStaff }: { game: GameVM; teamId: string; isStaff: boolean }) {
  const { t } = useTranslation()
  const { data: plan } = useTeamPlan(teamId)
  const { costEachCents } = tally(game)
  const paused = isGamePaused(plan, game.startsAt)
  const started = answering(game) === 'started'
  const day = IS_DEMO ? null : game.tournament
  const title = day ? (day.name ?? t('tournament.one')) : game.match && against(t, game.match.opponent)
  const details = [game.venue.name, game.venue.address, day && dayLine(t, day, started), costEachCents > 0 && t('teamHome.costEach', { amount: euros(costEachCents) })].filter(Boolean).join(' · ')
  return (
    <Panel aria-labelledby="pj">
      <Link to="/jogo/$eventId" params={{ eventId: game.id }} className="-m-4 mb-0 flex items-center gap-3 rounded-t-xl p-4 pb-0 hover:text-accent focus-visible:-outline-offset-2">
        <span className="min-w-0 flex-1">
          <h2 id="pj" className="m-0">
            <span className="block break-words text-sm font-normal text-muted">{[t(started ? 'teamHome.now' : game.kind === 'game' ? 'teamHome.nextGame' : 'teamHome.nextTraining'), title].filter(Boolean).join(' · ')}</span>
            <span className="mt-1 block font-display text-xl font-bold">
              {longDate(game.startsAt)} · {time(game.startsAt)}
            </span>
          </h2>
          <span className="mt-1 block break-words text-sm text-muted">{details}</span>
        </span>
        <RowArrow />
      </Link>
      <ChangeWaiting game={game} />
      {started && isStaff && !paused && <WhilePlaying game={game} />}
      <AnswerPanel game={game} breakdown paused={paused} />
    </Panel>
  )
}

/** For the captain and the admin, from the start of a game: close it, if it's a match, and book the next one without waiting for it to end. */
function WhilePlaying({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  return (
    <div className={`grid gap-2 ${game.match ? 'grid-cols-2' : ''}`}>
      {game.match &&
        (game.match.score ? (
          // The other team closed it first: its score and who scored are on the match's page.
          <Link to="/jogo/$eventId" params={{ eventId: game.id }} className={primaryClass}>
            {t('teamHome.confirmResult')}
          </Link>
        ) : (
          <Link to="/jogo/$eventId/resultado" params={{ eventId: game.id }} className={primaryClass}>
            {t('result.close')}
          </Link>
        ))}
      <Link to="/jogo/novo" className={secondaryClass}>
        {t('teamHome.scheduleAnother')}
      </Link>
    </div>
  )
}

function LaterGame({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const day = IS_DEMO ? null : game.tournament
  const title = day ? (day.name ?? t('tournament.one')) : game.match ? against(t, game.match.opponent) : t(game.kind === 'game' ? 'teamHome.game' : 'teamHome.training')
  const mine = myStatus(game)
  return (
    <Link to="/jogo/$eventId" params={{ eventId: game.id }} className={rowClass}>
      <RowDay top={weekdayShort(game.startsAt)} day={dayOfMonth(game.startsAt)} />
      <RowText title={`${title} · ${time(game.startsAt)}`} className={game.cancelled ? 'text-muted line-through' : ''}>
        {game.cancelled ? (
          <span className="font-semibold text-danger">{t('game.cancelled')}</span>
        ) : (
          <>
            {mine ? t(`teamHome.mine.${mine}`) : <Todo>{t('teamHome.mine.none')}</Todo>}
            {` · ${[day && dayLine(t, day), game.venue.name].filter(Boolean).join(' · ')}`}
            <ChangeWaiting game={game} />
          </>
        )}
      </RowText>
      <RowArrow />
    </Link>
  )
}

/** For the captain and the admin: the other team wants another day, time or pitch, and waits for an answer. */
function ChangeWaiting({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  if (!game.match?.change || game.match.change.mine) return null
  return (
    <span className="block text-sm">
      <Todo>{t('match.changeWaiting')}</Todo>
    </span>
  )
}

/** One thing at a time: notifications while nobody decided, then players for a team that's still too small, then the app on the home screen. */
function OneRequest() {
  const push = useAsksForPush()
  const mode = useInstallMode()
  const team = useTeamData()
  const { data: plan } = useTeamPlan(team.data?.team.id ?? '')
  if (!IS_DEMO && push.asks) return <PushPrompt putAway={push.putAway} />
  // An iPhone only gets notifications with the app installed.
  const install = (
    <div className="lg:hidden">
      <InstallButton variant="card" />
    </div>
  )
  if (!IS_DEMO && mode === 'ios') return install
  if (!team.data) return null
  const { team: info, members } = team.data
  return members.length < ENOUGH ? <FewPlayers count={members.length} max={plan?.places ?? info.max} /> : install
}

const ENOUGH = 10

/** While the team is still too small for a 5-a-side, points to the invite. */
function FewPlayers({ count, max }: { count: number; max: number }) {
  const { t } = useTranslation()
  return (
    <List>
      <Link to="/equipa" className={rowClass}>
        <RowText title={t('liveHome.fewPlayers', { count: ENOUGH - count })}>{t('invite.members', { count, max })}</RowText>
        <span className="shrink-0 text-sm font-semibold text-accent">{t('team.invite')}</span>
      </Link>
    </List>
  )
}

