import { Link, type LinkProps } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, Notice, PageHeader, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconCheck, IconChevron } from '@/components/icons'
import { SecondaryButton } from '@/components/ui'
import { orderLevelTeams } from '@/data/liveTournaments'
import { useReadAlerts } from '@/data/queries'
import { entryTotals, isHelper, isOpenTournament, isPlayed, isPlaying, isWritable, topScorers, tournamentCents, tournamentLink, type MyTournamentVM } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { euros, relativeDay } from '@/lib/format'
import { HelperView } from './HelpersPages'
import { useMyTournament, useTournamentAction } from './hooks'
import { ListedTick } from './Listed'
import { LinkButtons, MatchDays, PlayingNow, Prizes } from './parts'
import { dayText, daysText, namesOf } from './text'

/** One tournament of mine: how it stands, and what there is to do. For a helper, the matches to write. */
export function TournamentPage({ id }: { id: string }) {
  const { t } = useTranslation()
  const query = useMyTournament(id)
  useReadAlerts({ tournament: id })
  const tournament = query.data
  if (!tournament) return <LoadingScreen query={query} />
  const { name, venue, startsOn, state, format } = tournament
  const back = (
    <Link to="/torneios" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  if (isHelper(tournament))
    return (
      <DetailScreen header={<PageHeader title={t('tournament.one')} back={back} />}>
        <HelperView tournament={tournament} />
      </DetailScreen>
    )
  const edit = (
    <Link to="/torneios/$id/editar" params={{ id }} className="flex h-11 items-center px-3 text-sm font-semibold text-accent hover:text-accent-hover">
      {t('tournament.editShort')}
    </Link>
  )
  return (
    <DetailScreen header={<PageHeader title={t('tournament.one')} back={back} right={edit} />}>
      <div>
        <h2 className="m-0 break-words font-display text-[34px] font-bold leading-[1.05]">{name}</h2>
        <p className="m-0 mt-1.5 text-sm text-muted">{[dayText(startsOn), venue, t(`tournament.formats.${format}`)].join(' · ')}</p>
      </div>
      <State tournament={tournament} />
      <LevelTeams tournament={tournament} />
      {state === 'finished' && <Prizes tournament={tournament} />}
      {tournament.code && state !== 'stopped' && (
        <Panel aria-labelledby="pagina">
          <SectionLabel id="pagina">{t('tournament.page')}</SectionLabel>
          <p className="m-0 text-[13px] leading-snug text-soft">{t('tournament.pageText')}</p>
          <LinkButtons text={t('tournament.pageShare', { name })} url={tournamentLink(tournament.code)} sendLabel={t('tournament.send')} />
          <Link to="/torneio/$code" params={{ code: tournament.code }} className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-surface-2 text-sm font-semibold hover:bg-line">
            {t('tournament.seePage')}
            <IconChevron />
          </Link>
          {isWritable(state) && <ListedTick tournament={tournament} />}
        </Panel>
      )}
      {isWritable(state) && <ToWrite tournament={tournament} />}
      <Steps tournament={tournament} />
    </DetailScreen>
  )
}

/** Only when it isn't obvious: waiting, over, cancelled or off the air. */
function State({ tournament: { state, request, lastDay } }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  if (state === 'draft' || state === 'deleted') return null
  if (state === 'live') return <p className="m-0 text-[13px] text-soft">{t('tournament.stateText.live', { day: planDay(lastDay!) })}</p>
  const text = t(`tournament.stateText.${state}`, { amount: euros(request?.cents ?? 0), when: request ? relativeDay(request.createdAt) : '' })
  return <Notice tone={state === 'finished' ? 'ok' : 'warn'}>{text}</Notice>
}

/** What's being played and the first matches without a result: what the organiser came for, once it's running. */
function ToWrite({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const playing = tournament.matches.filter((m) => isPlaying(tournament, m))
  const next = tournament.matches.filter((m) => !isPlayed(m) && !playing.includes(m)).slice(0, 4)
  return (
    <>
      <PlayingNow tournament={tournament} id={tournament.id} matches={playing} />
      {next.length > 0 && (
        <section aria-labelledby="a-seguir" className="flex flex-col gap-2">
          <SectionLabel id="a-seguir">{t('tournament.next')}</SectionLabel>
          <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.nextText')}</p>
          <MatchDays tournament={tournament} id={tournament.id} matches={next} />
        </section>
      )}
    </>
  )
}

/** Teams, who has paid, matches, prizes, who helps, who scored and publishing, with what's done and what's missing in each. Once it's over only the people and the money are left: the page stays up, so the names can still be hidden and a helper sent away, and someone may still have to pay. */
function Steps({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const { id, teams, invites, matches, prizes, code, places, request, state, helpers = [], scorersPublic = null } = tournament
  const open = isOpenTournament(state)
  const sure = teams.filter((team) => invites[team.id]?.acceptedBy || invites[team.id]?.confirmed).length
  const step = (to: LinkProps['to'] & string, done: boolean, title: string, text: ReactNode) => (
    <li>
      <Link to={to as '/torneios/$id/equipas'} params={{ id }} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${done ? 'border-accent bg-accent text-bg' : 'border-line text-muted'}`}>{done && <IconCheck size={16} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{title}</span>
          <span className="mt-0.5 block text-xs leading-snug text-muted">{text}</span>
        </span>
        <IconChevron className="shrink-0 text-muted" />
      </Link>
    </li>
  )
  const teamsText = teams.length === 0 ? t('tournament.step.noTeams') : [t('tournament.teams', { count: teams.length }), t('tournament.step.sure', { count: sure })].join(' · ')
  const matchesText = matches.length === 0 ? t('tournament.step.noMatches') : `${t('tournament.matchCount', { count: matches.length })} · ${daysText(t, matches)}`
  const given = prizes.filter(Boolean).length
  const size = Math.max(10, teams.length)
  const publishText = code
    ? t('tournament.step.published', { places })
    : request
      ? t('tournament.step.asked', { amount: euros(request.cents) })
      : t('tournament.step.publish', { amount: euros(tournamentCents(size)), places: size + (size % 2) })
  const scorers = topScorers(tournament).length
  const scorersStep = [t(scorersPublic === null ? 'tournament.step.scorersUnsaid' : scorersPublic ? 'tournament.step.scorersShown' : 'tournament.step.scorersHidden'), scorers > 0 && t('tournament.step.scorerCount', { count: scorers })].filter(Boolean).join(' · ')
  const joined = helpers.filter((h) => h.account).length
  const totals = entryTotals(tournament)
  const asksMoney = !!tournament.entryCents || totals.paid > 0
  const entriesText = asksMoney
    ? [tournament.entryCents && t('tournament.step.entryPrice', { amount: euros(tournament.entryCents) }), t('tournament.entries.total', { paid: totals.paid, teams: totals.teams })].filter(Boolean).join(' · ')
    : t('tournament.step.entriesText')
  const entries = (open || asksMoney) && step('/torneios/$id/inscricoes', totals.teams > 0 && totals.paid === totals.teams, t('tournament.entries.title'), entriesText)
  const people = (
    <>
      {(open || helpers.length > 0) && step('/torneios/$id/ajudantes', joined > 0, t('tournament.step.helpers'), helpers.length > 0 ? [t('tournament.helperCount', { count: helpers.length }), t('tournament.step.joined', { count: joined })].join(' · ') : t('tournament.step.helpersText'))}
      {step('/torneios/$id/marcadores', scorersPublic !== null, t('tournament.scorers'), scorersStep)}
    </>
  )
  if (!open)
    return state === 'deleted' ? null : (
      <section aria-label={t('tournament.steps')}>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {entries}
          {people}
        </ol>
      </section>
    )
  return (
    <section aria-label={t('tournament.steps')}>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {step('/torneios/$id/equipas', teams.length >= 2 && sure === teams.length, t('tournament.step.teams'), teamsText)}
        {entries}
        {step('/torneios/$id/jogos', matches.length > 0, t(matches.length > 0 ? 'tournament.step.matches' : 'tournament.step.draw'), matchesText)}
        {step('/torneios/$id/premios', given > 0, t('tournament.step.prizes'), given > 0 ? t('tournament.step.prizeCount', { count: given }) : t('tournament.step.optional'))}
        {people}
        {step('/torneios/$id/publicar', !!code, t(code ? 'tournament.step.publishedTitle' : 'tournament.step.publishTitle'), publishText)}
      </ol>
    </section>
  )
}

/** Teams that ended level in everything, where it matters: the organiser says who's ahead, for example by drawing lots. */
export function LevelTeams({ tournament }: { tournament: MyTournamentVM }) {
  if (!isWritable(tournament.state)) return null
  return tournament.level.map((teams) => <Level key={teams.join()} tournament={tournament} teams={teams} />)
}

function Level({ tournament, teams }: { tournament: MyTournamentVM; teams: string[] }) {
  const { t } = useTranslation()
  const names = namesOf(tournament)
  const save = useTournamentAction((order: string[]) => orderLevelTeams(tournament.id, order))
  const [order, setOrder] = useState<string[]>([])
  const rest = teams.filter((team) => !order.includes(team))
  function choose(team: string) {
    const next = [...order, team]
    const last = rest.filter((x) => x !== team)
    setOrder(next)
    // With one left, there's nothing else to ask.
    if (last.length === 1) save.mutate([...next, ...last], { onError: () => setOrder([]) })
  }
  return (
    <section className="flex flex-col gap-2.5 rounded-[14px] border border-warn-line bg-warn-bg p-3.5 text-warn-ink">
      <div>
        <h3 className="m-0 text-[15px] font-bold">{t('tournament.levelTitle', { teams: teams.map((x) => names.get(x)).join(', ') })}</h3>
        <p className="m-0 mt-1 text-[13px] leading-snug">{t('tournament.levelText')}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold">{t(order.length === 0 ? 'tournament.levelFirst' : 'tournament.levelNext')}</span>
        {rest.map((team) => (
          <SecondaryButton key={team} type="button" disabled={save.isPending} onClick={() => choose(team)} className="px-3 leading-tight">
            {names.get(team)}
          </SecondaryButton>
        ))}
      </div>
      <ErrorNotice error={save.error} />
    </section>
  )
}
