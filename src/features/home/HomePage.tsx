import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Panel, SectionLabel, SlotsBar, TabScreen } from '@/components/bits'
import { IconChevron, IconPlus } from '@/components/icons'
import { InstallButton } from '@/components/InstallButton'
import { Card, Logo } from '@/components/ui'
import { answering, myStatus, tally, type GameVM } from '@/data/games'
import { isGamePaused } from '@/data/plan'
import { useGames, useMyTeams, useTeamData, useTeamPlan } from '@/data/queries'
import { AnswerPanel, DeadlineLabel } from '@/features/game/AnswerPanel'
import { GuestPayments } from '@/features/money/GuestPayments'
import { against } from '@/features/match/against'
import { MyChallenges } from '@/features/match/MyChallenges'
import { RecentMatches } from '@/features/match/PlayedMatches'
import { MoneyCard } from '@/features/money/PaymentsPage'
import { BellLink } from '@/features/notifications/BellLink'
import { PushPrompt } from '@/features/notifications/PushSettings'
import { PlanNotice } from '@/features/plan/PlanNotice'
import { MyInvites } from '@/features/players/MyInvites'
import { PollsSection } from '@/features/polls/PollsSection'
import { NoTeamPage } from '@/features/team/NoTeamPage'
import { TeamSwitcher } from '@/features/team/TeamSwitcher'
import { MyTournaments } from '@/features/tournament/MyTournaments'
import { dayLine } from '@/features/tournament/text'
import { IS_DEMO } from '@/lib/demoMode'
import { dayOfMonth, euros, monthShort, time, weekdayShort } from '@/lib/format'

/** Início: the next game and my answer, what comes after it, payments with something left to do, and the team's polls. */
export function HomePage() {
  const teams = useMyTeams()
  if (!teams.data) return <LoadingScreen query={teams} />
  return teams.data.length === 0 ? <NoTeamPage tab="home" /> : <WithTeam />
}

const primaryLink = 'flex h-12 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[15px] font-bold text-bg hover:bg-accent-hover'

function WithTeam() {
  const { t } = useTranslation()
  const games = useGames()
  if (!games.data) return <LoadingScreen query={games} />
  const { team, role } = games.data
  // A match that my team has closed makes room for the next one. It's under "Resultados" from then on.
  const list = games.data.games.filter((g) => answering(g) !== 'over')
  const next = list.find((g) => g.kind === 'game' && !g.cancelled) ?? list.find((g) => !g.cancelled)
  const later = list.filter((g) => g !== next).slice(0, 5)

  const header = (
    <header className="flex items-center justify-between gap-3 px-4 pb-2.5 pt-3.5">
      <span className="lg:hidden">
        <Logo />
      </span>
      <h1 className="sr-only lg:not-sr-only lg:font-display lg:text-[32px] lg:font-bold lg:leading-none">{t('nav.home')}</h1>
      <div className="flex min-w-0 items-center gap-1">
        <TeamSwitcher currentId={team.id} name={team.name} />
        {!IS_DEMO && <BellLink />}
      </div>
    </header>
  )

  return (
    <TabScreen header={header}>
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="flex flex-col gap-3">
          <PlanNotice teamId={team.id} />
          {!IS_DEMO && <MyChallenges />}
          <MyInvites />
          {!IS_DEMO && <RecentMatches teamId={team.id} isStaff={role.isStaff} />}
          {next ? (
            <NextGameCard game={next} teamId={team.id} isStaff={role.isStaff} />
          ) : (
            <Card className="flex flex-col gap-3">
              <p className="m-0 text-sm text-soft">{t(role.isStaff ? 'teamHome.noGames' : 'teamHome.noGamesMember')}</p>
              {role.isStaff && (
                <Link to="/jogo/novo" className={primaryLink}>
                  <IconPlus size={18} />
                  {t('teamHome.schedule')}
                </Link>
              )}
            </Card>
          )}
          {!IS_DEMO && <PushPrompt />}
          <FewPlayers />
        </div>
        <div className="flex flex-col gap-3">
          {(later.length > 0 || (role.isStaff && next)) && (
            <section aria-labelledby="as" className="flex flex-col gap-2">
              <div className="mt-1 flex items-center justify-between">
                <SectionLabel id="as">{t('teamHome.upNext')}</SectionLabel>
                {role.isStaff && (
                  <Link to="/jogo/novo" className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
                    <IconPlus size={16} />
                    {t('teamHome.schedule')}
                  </Link>
                )}
              </div>
              {later.map((g) => (
                <LaterGame key={g.id} game={g} />
              ))}
            </section>
          )}
          {!IS_DEMO && <MyTournaments />}
          <MoneyCard />
          <GuestPayments onlyOwed />
          <PollsSection />
        </div>
      </div>
      <div className="lg:hidden">
        <InstallButton variant="card" />
      </div>
    </TabScreen>
  )
}

function NextGameCard({ game, teamId, isStaff }: { game: GameVM; teamId: string; isStaff: boolean }) {
  const { t } = useTranslation()
  const { data: plan } = useTeamPlan(teamId)
  const { costEachCents } = tally(game)
  const paused = isGamePaused(plan, game.startsAt)
  const started = answering(game) === 'started'
  const day = IS_DEMO ? null : game.tournament
  const title = day ? (day.name ?? t('tournament.one')) : game.match && against(t, game.match.opponent)
  const details = [day && dayLine(t, day, started), game.venue.address, costEachCents > 0 && t('teamHome.costEach', { amount: euros(costEachCents) })].filter(Boolean).join(' · ')
  return (
    <Panel aria-labelledby="pj">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel id="pj">{t(started ? 'teamHome.now' : game.kind === 'game' ? 'teamHome.nextGame' : 'teamHome.nextTraining')}</SectionLabel>
        <DeadlineLabel game={game} />
      </div>
      <div className="flex items-center gap-3">
        <div className="w-14 shrink-0 rounded-[10px] bg-surface-2 py-1.5 text-center">
          <div className="text-[11px] font-semibold text-muted">{weekdayShort(game.startsAt)}</div>
          <div className="font-display text-[30px] font-bold leading-none">{dayOfMonth(game.startsAt)}</div>
          <div className="text-[11px] font-semibold text-muted">{monthShort(game.startsAt)}</div>
        </div>
        <div className="min-w-0 flex-1">
          {title && <div className="break-words text-[17px] font-bold leading-tight">{title}</div>}
          <div className={title ? 'mt-0.5 text-[15px] font-semibold' : 'text-[17px] font-semibold'}>
            {time(game.startsAt)} · {game.venue.name}
          </div>
          {details && <div className="mt-0.5 text-[13px] text-muted">{details}</div>}
        </div>
      </div>
      <ChangeWaiting game={game} />
      {started && isStaff && !paused && <WhilePlaying game={game} />}
      <AnswerPanel game={game} countLabel={t('teamHome.confirmedOf', { min: game.minPlayers })} breakdown paused={paused} />
      <Link
        to="/jogo/$eventId"
        params={{ eventId: game.id }}
        className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-surface-2 text-sm font-semibold hover:bg-line"
      >
        {t('teamHome.seeGame')}
        <IconChevron />
      </Link>
    </Panel>
  )
}

const half = 'flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] px-2 py-2 text-center text-sm leading-tight'

/** For the captain and the admin, from the start of a game: close it, if it's a match, and book the next one without waiting for it to end. */
function WhilePlaying({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const close = `${half} bg-accent font-bold text-bg hover:bg-accent-hover`
  return (
    <div className={`grid gap-2 ${game.match ? 'grid-cols-2' : ''}`}>
      {game.match &&
        (game.match.score ? (
          // The other team closed it first: its score and who scored are on the match's page.
          <Link to="/jogo/$eventId" params={{ eventId: game.id }} className={close}>
            {t('teamHome.confirmResult')}
          </Link>
        ) : (
          <Link to="/jogo/$eventId/resultado" params={{ eventId: game.id }} className={close}>
            {t('result.close')}
          </Link>
        ))}
      <Link to="/jogo/novo" className={`${half} border border-line bg-surface font-semibold hover:border-muted`}>
        {t('teamHome.scheduleAnother')}
      </Link>
    </div>
  )
}

function LaterGame({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  const day = IS_DEMO ? null : game.tournament
  const title = day ? (day.name ?? t('tournament.one')) : game.match ? against(t, game.match.opponent) : t(game.kind === 'game' ? 'teamHome.game' : 'teamHome.training')
  return (
    <Link to="/jogo/$eventId" params={{ eventId: game.id }} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-muted">
      <div className="w-10 shrink-0 text-center">
        <div className="text-[11px] font-semibold text-muted">{weekdayShort(game.startsAt)}</div>
        <div className="font-display text-2xl font-bold leading-none">{dayOfMonth(game.startsAt)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className={`break-words text-[15px] font-semibold ${game.cancelled ? 'text-muted line-through' : ''}`}>
          {title} · {time(game.startsAt)}
        </div>
        {day && !game.cancelled && <div className="mt-0.5 break-words text-[13px] text-soft">{dayLine(t, day)}</div>}
        <div className="mt-0.5 truncate text-xs text-muted">
          {game.cancelled ? (
            <span className="font-semibold text-danger">{t('game.cancelled')}</span>
          ) : (
            t('teamHome.eventLine', { venue: game.venue.name, going: tally(game).going, mine: t(`teamHome.mine.${myStatus(game) ?? 'none'}`) })
          )}
        </div>
        <ChangeWaiting game={game} />
      </div>
      <IconChevron className="text-muted" />
    </Link>
  )
}

/** For the captain and the admin: the other team wants another day, time or pitch, and waits for an answer. */
function ChangeWaiting({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  if (!game.match?.change || game.match.change.mine) return null
  return <div className="mt-0.5 text-[13px] font-semibold text-accent">{t('match.changeWaiting')}</div>
}

/** While the team is still too small for a 5-a-side, points to the invite. */
function FewPlayers() {
  const { t } = useTranslation()
  const team = useTeamData()
  const { data: plan } = useTeamPlan(team.data?.team.id ?? '')
  if (!team.data || team.data.members.length >= 10) return null
  const { team: info, members } = team.data
  const max = plan?.places ?? info.max
  return (
    <Panel aria-labelledby="my-team">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="my-team" className="m-0 min-w-0 truncate text-base font-bold">
          {info.name}
        </h2>
        <span className="shrink-0 text-[13px] text-muted">{t('invite.members', { count: members.length, max })}</span>
      </div>
      <SlotsBar filled={members.length} total={max} />
      <p className="m-0 text-[13px] leading-snug text-muted">{t('liveHome.fewPlayers')}</p>
      <Link to="/equipa" className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-surface-2 text-sm font-semibold hover:bg-line">
        {t('liveHome.invite')}
        <IconChevron />
      </Link>
    </Panel>
  )
}
