import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ask } from '@/components/ask'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, Notice, PageHeader, SectionTitle, titleClass } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { labelClass } from '@/components/fields'
import { DangerButton, ErrorText, inputClass, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { clearTournamentResult, moveMatch, saveTournamentResult } from '@/data/liveTournaments'
import { goalsIn, isHelper, isOpenTournament, isPlayed, isPlaying, isWritable, matchStep, topScorers, type MyTournamentVM, type Scorer, type TournamentMatchVM, type TournamentResultInput } from '@/data/tournaments'
import { Goals } from '@/features/match/ResultPage'
import { dateValue, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useMyTournament, useTournamentAction } from './hooks'
import { NeedsOnline } from './OwnerScreen'
import { canStart, PlayPanel } from './Playing'
import { ScorersField } from './Scorers'
import { namesOf, roundText, sideText } from './text'

/** One match: playing it and its result, for the organiser and whoever helps, and moving it to another time or pitch, only for the organiser. */
export function TournamentMatchPage({ id, matchId }: { id: string; matchId: string }) {
  const { t } = useTranslation()
  const query = useMyTournament(id)
  // Starts from what's written now, not from an older copy kept on this device. Once open it stays, also while it refreshes.
  const [isOpen, setIsOpen] = useState(false)
  const isReady = !!query.data && (!query.isFetching || query.isFetchedAfterMount)
  if (isReady && !isOpen) setIsOpen(true)
  if (!query.data || !(isReady || isOpen)) return <LoadingScreen query={query} gone="tournament" />
  const match = query.data.matches.find((m) => m.id === matchId)
  const back = (
    <Link to={listOf(query.data)} params={{ id }} aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  return (
    <DetailScreen header={<PageHeader where={match ? t('tournament.match', { number: match.number }) : t('tournament.matches')} back={back} />}>
      {match ? <Match tournament={query.data} match={match} /> : <Notice tone="warn">{t('errors.tournament_changed')}</Notice>}
    </DetailScreen>
  )
}

/** Where the matches are. A helper has them on the tournament's own page. */
const listOf = (tournament: MyTournamentVM) => (isHelper(tournament) ? '/torneios/$id' : '/torneios/$id/jogos')

function Match({ tournament, match }: { tournament: MyTournamentVM; match: TournamentMatchVM }) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(match)
  const names = namesOf(tournament)
  const [home, away] = [sideText(t, names, match.home, match.homeFrom), sideText(t, names, match.away, match.awayFrom)]
  const known = !!match.home && !!match.away
  const writtenBy = isPlayed(match) && tournament.written?.[match.id]
  const left = tournament.teams.some((team) => team.left && (team.id === match.home || team.id === match.away))
  // Someone else wrote it meanwhile: says so, instead of changing under the person's fingers.
  const changed = opened.version !== match.version && (
    <Notice tone="warn">
      <p className="m-0">{t('tournament.changedMeanwhile')}</p>
      <button type="button" onClick={() => setOpened(match)} className="-mb-2 min-h-11 font-semibold underline underline-offset-4">
        {t('result.seeIt')}
      </button>
    </Notice>
  )
  return (
    <>
      <div>
        <h1 className={titleClass}>
          {home} × {away}
        </h1>
        <p className="m-0 mt-1 text-base text-muted">{[roundText(t, match, tournament.format), longDate(match.startsAt), time(match.startsAt), t('tournament.pitch', { number: match.pitch })].join(' · ')}</p>
        {writtenBy && <p className="m-0 mt-1 text-sm text-muted">{t('tournament.writtenBy', { name: writtenBy })}</p>}
      </div>
      {isWritable(tournament.state) ? (
        known && !left ? (
          <>
            {!isPlayed(match) && <PlayPanel tournament={tournament} match={match} />}
            {/* The steps don't change the version, so what's typed here stays while it's being played. */}
            <Result key={opened.version} tournament={tournament} match={opened} now={match} home={home} away={away} changed={changed} />
          </>
        ) : (
          <Notice>{t(known ? 'tournament.leftNote' : 'tournament.unknownNote')}</Notice>
        )
      ) : (
        <Notice tone="warn">{t(tournament.code ? `tournament.stateText.${tournament.state as 'ended'}` : 'errors.tournament_not_published')}</Notice>
      )}
      {isOpenTournament(tournament.state) && !isPlayed(match) && !isPlaying(tournament, match) && !isHelper(tournament) && <Move key={match.startsAt} tournament={tournament} match={match} />}
    </>
  )
}

type Side = 'home' | 'away'
const SIDES: Side[] = ['home', 'away']

/** match is what was there when this opened, and now what's there now. */
function Result({ tournament, match, now, home, away, changed }: { tournament: MyTournamentVM; match: TournamentMatchVM; now: TournamentMatchVM; home: string; away: string; changed: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const [typed, setTyped] = useState({ home: match.homeGoals ?? 0, away: match.awayGoals ?? 0 })
  const [scorers, setScorers] = useState<Record<Side, Scorer[]>>(() => {
    const of = (side: Side) => (tournament.scorers ?? []).filter((s) => s.match === match.number && s.side === side)
    return { home: of('home'), away: of('away') }
  })
  // What's in the box of each team and wasn't added yet.
  const [names, setNames] = useState({ home: '', away: '' })
  const [stuck, setStuck] = useState(false)
  // A goal given to someone is a goal of the team. Taking it back undoes that, unless the score was typed.
  const goals = { home: Math.max(typed.home, goalsIn(scorers.home)), away: Math.max(typed.away, goalsIn(scorers.away)) }
  const [pens, setPens] = useState({ home: match.homePens ?? 0, away: match.awayPens ?? 0 })
  const [noShow, setNoShow] = useState<'nobody' | 'home' | 'away'>(match.noShow ?? 'nobody')
  const [problem, setProblem] = useState<string | null>(null)
  const save = useTournamentAction((input: TournamentResultInput) => saveTournamentResult(match.id, input))
  const clear = useTournamentAction(() => clearTournamentResult(match.id, match.version))
  const busy = save.isPending || clear.isPending
  const stale = !busy && !save.isSuccess && !clear.isSuccess && changed
  const byPens = match.stage !== 'table' && noShow === 'nobody' && goals.home === goals.away
  const step = matchStep(now)
  const playing = isPlaying(tournament, now)
  // Before it starts, starting it is the main thing to do here.
  const starts = step === 'waiting' && canStart(tournament)
  const Save = starts ? SecondaryButton : PrimaryButton
  const goBack = () => void navigate({ to: listOf(tournament), params: { id: tournament.id }, replace: true })

  function type(side: Side, value: number) {
    setTyped({ ...typed, [side]: value })
    setStuck(value < goalsIn(scorers[side]))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const waiting = noShow === 'nobody' && (names.home.trim() || names.away.trim())
    const problem = byPens && pens.home === pens.away ? t('errors.penalties_needed') : waiting ? t('tournament.scorerWaiting', { name: waiting }) : null
    setProblem(problem)
    if (problem) return
    if (tournament.parts === 2 && (step === 'first' || step === 'break') && noShow === 'nobody' && !(await ask(t('tournament.play.endEarly'), t('tournament.play.endNow'), { danger: false }))) return
    const all = noShow === 'nobody' ? SIDES.flatMap((side) => scorers[side].map(({ name, goals }) => ({ side, name, goals }))) : []
    save.mutate({ home: goals.home, away: goals.away, homePens: byPens ? pens.home : null, awayPens: byPens ? pens.away : null, noShow: noShow === 'nobody' ? null : noShow, scorers: all, version: match.version }, { onSuccess: goBack })
  }

  async function erase() {
    if (await ask(t('tournament.clearConfirm'), t('tournament.clear'))) clear.mutate(undefined, { onSuccess: goBack })
  }

  const best = topScorers(tournament)
  const scorersOf = (side: Side, team: string) => (
    <ScorersField
      team={team}
      goals={goals[side]}
      scorers={scorers[side]}
      known={best.filter((s) => s.team === match[side]).map((s) => s.name)}
      text={names[side]}
      onText={(text) => {
        setNames({ ...names, [side]: text })
        setProblem(null)
      }}
      onChange={(next) => {
        setScorers({ ...scorers, [side]: next })
        setStuck(false)
      }}
    />
  )

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {(playing || starts) && (
        <div className="mt-2">
          <SectionTitle>{t('result.title')}</SectionTitle>
          <p className="m-0 mt-1 text-sm text-muted">{t(playing ? 'tournament.play.endText' : 'tournament.play.orWrite')}</p>
        </div>
      )}
      {noShow === 'nobody' ? (
        <div className="grid grid-cols-2 gap-2">
          <Goals label={home} value={goals.home} onChange={(n) => type('home', n)} />
          <Goals label={away} value={goals.away} onChange={(n) => type('away', n)} />
        </div>
      ) : (
        <Notice>{t('tournament.noShowText', { winner: noShow === 'home' ? away : home })}</Notice>
      )}
      {stuck && <ErrorText>{t('tournament.lowerFirst')}</ErrorText>}
      {byPens && (
        <section className="flex flex-col gap-2">
          <div>
            <SectionTitle>{t('tournament.pens')}</SectionTitle>
            <p className="m-0 mt-1 text-sm text-muted">{t('tournament.pensText')}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Goals label={home} value={pens.home} onChange={(n) => setPens({ ...pens, home: n })} />
            <Goals label={away} value={pens.away} onChange={(n) => setPens({ ...pens, away: n })} />
          </div>
        </section>
      )}
      {noShow === 'nobody' && (
        <section aria-labelledby="marcadores" className="flex flex-col gap-3">
          <div>
            <SectionTitle id="marcadores">{t('tournament.scorers')}</SectionTitle>
            <p className="m-0 mt-1 text-sm text-muted">
              {t(byPens ? 'tournament.scorersTextPens' : 'tournament.scorersText')} {t(tournament.scorersPublic ? 'tournament.scorersShown' : 'tournament.scorersHidden')}
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {scorersOf('home', home)}
            {scorersOf('away', away)}
          </div>
        </section>
      )}
      <Choice
        label={t('tournament.noShowTitle')}
        value={noShow}
        onChange={setNoShow}
        options={[
          { value: 'nobody', label: t('tournament.nobodyMissing') },
          { value: 'home', label: home },
          { value: 'away', label: away },
        ]}
      />
      {stale ? <div role="alert">{stale}</div> : problem ? <ErrorText>{problem}</ErrorText> : <ErrorNotice error={save.error ?? clear.error} />}
      <NeedsOnline />
      <Save type="submit" disabled={busy || !online || !!stale}>
        {t(playing ? 'tournament.play.end' : 'result.save')}
      </Save>
      {isPlayed(match) && (
        <DangerButton type="button" disabled={busy || !online || !!stale} onClick={() => void erase()}>
          {t('tournament.clear')}
        </DangerButton>
      )}
    </form>
  )
}

function Move({ tournament, match }: { tournament: MyTournamentVM; match: TournamentMatchVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const [date, setDate] = useState(dateValue(match.startsAt))
  const [at, setAt] = useState(time(match.startsAt))
  const [pitch, setPitch] = useState(match.pitch)
  const move = useTournamentAction(() => moveMatch(match.id, date, at, pitch))
  function submit(event: FormEvent) {
    event.preventDefault()
    if (date && at) move.mutate(undefined, { onSuccess: () => void navigate({ to: '/torneios/$id/jogos', params: { id: tournament.id }, replace: true }) })
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-3 border-t border-line pt-5">
      <SectionTitle>{t('tournament.move')}</SectionTitle>
      <label className={labelClass}>
        {t('gameForm.date')}
        <TextInput type="date" value={date} min={tournament.startsOn} max={tournament.lastDay ?? undefined} onChange={(e) => setDate(e.target.value)} className="[color-scheme:dark]" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          {t('gameForm.time')}
          <TextInput type="time" value={at} onChange={(e) => setAt(e.target.value)} className="[color-scheme:dark]" />
        </label>
        <label className={labelClass}>
          {t('gameForm.venue')}
          <select value={pitch} onChange={(e) => setPitch(Number(e.target.value))} className={inputClass}>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ErrorNotice error={move.error} />
      <SecondaryButton type="submit" disabled={move.isPending || !online}>
        {t('tournament.moveButton')}
      </SecondaryButton>
    </form>
  )
}
