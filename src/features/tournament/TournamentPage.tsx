import { Link, type LinkProps } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, List, LoadingScreen, Notice, PageHeader, RowArrow, rowClass, RowText, Section, SectionTitle, titleClass, Todo } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { primaryClass, SecondaryButton, textLinkClass } from '@/components/ui'
import { orderLevelTeams } from '@/data/liveTournaments'
import { useReadAlerts } from '@/data/queries'
import { entryTotals, isHelper, isOpenTournament, hasBegun, isPlayed, isPlaying, isWritable, topScorers, tournamentCents, tournamentLink, type MyTournamentVM } from '@/data/tournaments'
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
  if (!tournament) return <LoadingScreen query={query} gone="tournament" />
  const { name, venue, startsOn, state, format } = tournament
  const back = (
    <Link to="/torneios" aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  if (isHelper(tournament))
    return (
      <DetailScreen header={<PageHeader where={t('tournament.one')} back={back} />}>
        <HelperView tournament={tournament} />
      </DetailScreen>
    )
  const edit = (
    <Link to="/torneios/$id/editar" params={{ id }} className={`${textLinkClass} px-3`}>
      {t('tournament.editShort')}
    </Link>
  )
  return (
    <DetailScreen header={<PageHeader where={t('tournament.one')} back={back} right={edit} />}>
      <div>
        <h1 className={titleClass}>{name}</h1>
        <p className="m-0 mt-1 text-base text-muted">{[dayText(startsOn), venue, t(`tournament.formats.${format}`)].join(' · ')}</p>
      </div>
      <State tournament={tournament} />
      <LevelTeams tournament={tournament} />
      {state === 'finished' && <Prizes tournament={tournament} />}
      {isWritable(state) && <ToWrite tournament={tournament} />}
      {state === 'draft' && <NextStep tournament={tournament} />}
      <Steps tournament={tournament} />
      {tournament.code && state !== 'stopped' && (
        <Section title={t('tournament.page')} action={<SeePage code={tournament.code} />}>
          <p className="m-0 text-sm text-muted">{t('tournament.pageText')}</p>
          <LinkButtons plain text={t('tournament.pageShare', { name })} url={tournamentLink(tournament.code)} sendLabel={t('tournament.send')} />
          {isWritable(state) && <ListedTick tournament={tournament} />}
        </Section>
      )}
    </DetailScreen>
  )
}

function SeePage({ code }: { code: string }) {
  const { t } = useTranslation()
  return (
    <Link to="/torneio/$code" params={{ code }} className={textLinkClass}>
      {t('tournament.seePage')}
    </Link>
  )
}

/** While it's being prepared: writing down the teams, and then asking for it to be published. */
function NextStep({ tournament: { id, teams } }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  return teams.length < 2 ? (
    <Link to="/torneios/$id/equipas" params={{ id }} className={primaryClass}>
      {t('tournament.addTeams')}
    </Link>
  ) : (
    <Link to="/torneios/$id/publicar" params={{ id }} className={primaryClass}>
      {t('tournament.step.publishTitle')}
    </Link>
  )
}

/** Only when it isn't obvious: waiting, over, cancelled or off the air. */
function State({ tournament: { state, request, lastDay } }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  if (state === 'draft' || state === 'deleted') return null
  if (state === 'live') return <p className="m-0 -mt-3 text-sm text-muted">{t('tournament.stateText.live', { day: planDay(lastDay!) })}</p>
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
          <SectionTitle id="a-seguir">{t('tournament.next')}</SectionTitle>
          {/* Until they've done it once. */}
          {!tournament.matches.some(hasBegun) && <p className="m-0 text-sm text-muted">{t('tournament.nextText')}</p>}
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
  const step = (to: LinkProps['to'] & string, title: string, text: ReactNode) => (
    <li>
      <Link to={to as '/torneios/$id/equipas'} params={{ id }} className={rowClass}>
        <RowText title={title}>{text}</RowText>
        <RowArrow />
      </Link>
    </li>
  )
  const teamsText = teams.length === 0 ? <Todo>{t('tournament.step.noTeams')}</Todo> : [t('tournament.teams', { count: teams.length }), t('tournament.step.sure', { count: sure })].join(' · ')
  const matchesText = matches.length === 0 ? <Todo>{t('tournament.step.noMatches')}</Todo> : `${t('tournament.matchCount', { count: matches.length })} · ${daysText(t, matches)}`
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
  const entries = (open || asksMoney) && step('/torneios/$id/inscricoes', t('tournament.entries.title'), entriesText)
  const people = (
    <>
      {(open || helpers.length > 0) && step('/torneios/$id/ajudantes', t('tournament.step.helpers'), helpers.length > 0 ? [t('tournament.helperCount', { count: helpers.length }), t('tournament.step.joined', { count: joined })].join(' · ') : t('tournament.step.helpersText'))}
      {step('/torneios/$id/marcadores', t('tournament.scorers'), scorersStep)}
    </>
  )
  if (!open)
    return state === 'deleted' ? null : (
      <section aria-label={t('tournament.steps')}>
        <List as="ol">
          {entries}
          {people}
        </List>
      </section>
    )
  return (
    <section aria-label={t('tournament.steps')}>
      <List as="ol">
        {step('/torneios/$id/equipas', t('tournament.step.teams'), teamsText)}
        {entries}
        {step('/torneios/$id/jogos', t(matches.length > 0 ? 'tournament.step.matches' : 'tournament.step.draw'), matchesText)}
        {step('/torneios/$id/premios', t('tournament.step.prizes'), given > 0 ? t('tournament.step.prizeCount', { count: given }) : t('tournament.step.optional'))}
        {people}
        {step('/torneios/$id/publicar', t(code ? 'tournament.step.publishedTitle' : 'tournament.step.publishTitle'), publishText)}
      </List>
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
    <section className="flex flex-col gap-3 rounded-xl border border-warn-line bg-warn-bg p-4 text-warn-ink">
      <div>
        <SectionTitle>{t('tournament.levelTitle', { teams: teams.map((x) => names.get(x)).join(', ') })}</SectionTitle>
        <p className="m-0 mt-1 text-sm">{t('tournament.levelText')}</p>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{t(order.length === 0 ? 'tournament.levelFirst' : 'tournament.levelNext')}</span>
        {rest.map((team) => (
          <SecondaryButton key={team} type="button" disabled={save.isPending} onClick={() => choose(team)}>
            {names.get(team)}
          </SecondaryButton>
        ))}
      </div>
      <ErrorNotice error={save.error} />
    </section>
  )
}
