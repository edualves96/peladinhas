import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, Notice, PageHeader, SectionLabel } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { clearTournamentResult, moveMatch, saveTournamentResult } from '@/data/liveTournaments'
import { isOpenTournament, isPlayed, isWritable, type MyTournamentVM, type TournamentMatchVM, type TournamentResultInput } from '@/data/tournaments'
import { Goals } from '@/features/match/ResultPage'
import { dateValue, longDate, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useMyTournament, useTournamentAction } from './hooks'
import { fieldLabel, NeedsOnline } from './OwnerScreen'
import { namesOf, roundText, sideText } from './text'

/** One match of the organiser's: its result, and moving it to another time or pitch. */
export function TournamentMatchPage({ id, matchId }: { id: string; matchId: string }) {
  const { t } = useTranslation()
  const query = useMyTournament(id)
  // Starts from what's written now, not from an older copy kept on this device. Once open it stays, also while it refreshes.
  const [isOpen, setIsOpen] = useState(false)
  const isReady = !!query.data && (!query.isFetching || query.isFetchedAfterMount)
  if (isReady && !isOpen) setIsOpen(true)
  if (!query.data || !(isReady || isOpen)) return <LoadingScreen query={query} />
  const match = query.data.matches.find((m) => m.id === matchId)
  const back = (
    <Link to="/torneios/$id/jogos" params={{ id }} aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  return (
    <DetailScreen header={<PageHeader title={match ? t('tournament.match', { number: match.number }) : t('tournament.matches')} back={back} />}>
      {match ? <Match tournament={query.data} match={match} /> : <Notice tone="warn">{t('errors.tournament_changed')}</Notice>}
    </DetailScreen>
  )
}

function Match({ tournament, match }: { tournament: MyTournamentVM; match: TournamentMatchVM }) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(match)
  const names = namesOf(tournament)
  const [home, away] = [sideText(t, names, match.home, match.homeFrom), sideText(t, names, match.away, match.awayFrom)]
  const known = !!match.home && !!match.away
  const left = tournament.teams.some((team) => team.left && (team.id === match.home || team.id === match.away))
  // Someone else wrote it meanwhile: says so, instead of changing under the person's fingers.
  const changed = opened.version !== match.version && (
    <Notice tone="warn">
      <p className="m-0">{t('tournament.changedMeanwhile')}</p>
      <button type="button" onClick={() => setOpened(match)} className="mt-1 h-9 font-bold underline underline-offset-4">
        {t('result.seeIt')}
      </button>
    </Notice>
  )
  return (
    <>
      <div>
        <h2 className="m-0 break-words font-display text-[30px] font-bold leading-[1.05]">
          {home} × {away}
        </h2>
        <p className="m-0 mt-1.5 text-[13px] text-muted">{[roundText(t, match, tournament.format), longDate(match.startsAt), time(match.startsAt), t('tournament.pitch', { number: match.pitch })].join(' · ')}</p>
      </div>
      {isWritable(tournament.state) ? (
        known && !left ? (
          <Result key={opened.version} tournament={tournament} match={opened} home={home} away={away} changed={changed} />
        ) : (
          <Notice>{t(known ? 'tournament.leftNote' : 'tournament.unknownNote')}</Notice>
        )
      ) : (
        <Notice tone="warn">{t(tournament.code ? `tournament.stateText.${tournament.state as 'ended'}` : 'errors.tournament_not_published')}</Notice>
      )}
      {isOpenTournament(tournament.state) && !isPlayed(match) && <Move key={match.startsAt} tournament={tournament} match={match} />}
    </>
  )
}

function Result({ tournament, match, home, away, changed }: { tournament: MyTournamentVM; match: TournamentMatchVM; home: string; away: string; changed: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const [goals, setGoals] = useState({ home: match.homeGoals ?? 0, away: match.awayGoals ?? 0 })
  const [pens, setPens] = useState({ home: match.homePens ?? 0, away: match.awayPens ?? 0 })
  const [noShow, setNoShow] = useState<'nobody' | 'home' | 'away'>(match.noShow ?? 'nobody')
  const [problem, setProblem] = useState(false)
  const save = useTournamentAction((input: TournamentResultInput) => saveTournamentResult(match.id, input))
  const clear = useTournamentAction(() => clearTournamentResult(match.id, match.version))
  const busy = save.isPending || clear.isPending
  const stale = !busy && !save.isSuccess && !clear.isSuccess && changed
  const byPens = match.stage !== 'table' && noShow === 'nobody' && goals.home === goals.away
  const goBack = () => void navigate({ to: '/torneios/$id/jogos', params: { id: tournament.id }, replace: true })

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing = byPens && pens.home === pens.away
    setProblem(missing)
    if (missing) return
    save.mutate({ home: goals.home, away: goals.away, homePens: byPens ? pens.home : null, awayPens: byPens ? pens.away : null, noShow: noShow === 'nobody' ? null : noShow, version: match.version }, { onSuccess: goBack })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {noShow === 'nobody' ? (
        <div className="grid grid-cols-2 gap-2">
          <Goals label={home} value={goals.home} onChange={(n) => setGoals({ ...goals, home: n })} />
          <Goals label={away} value={goals.away} onChange={(n) => setGoals({ ...goals, away: n })} />
        </div>
      ) : (
        <Notice>{t('tournament.noShowText', { winner: noShow === 'home' ? away : home })}</Notice>
      )}
      {byPens && (
        <section className="flex flex-col gap-2">
          <SectionLabel>{t('tournament.pens')}</SectionLabel>
          <p className="m-0 text-[13px] leading-snug text-muted">{t('tournament.pensText')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Goals label={home} value={pens.home} onChange={(n) => setPens({ ...pens, home: n })} />
            <Goals label={away} value={pens.away} onChange={(n) => setPens({ ...pens, away: n })} />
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
      {stale ? <div role="alert">{stale}</div> : problem ? <ErrorText>{t('errors.penalties_needed')}</ErrorText> : <ErrorNotice error={save.error ?? clear.error} />}
      <NeedsOnline />
      <PrimaryButton type="submit" disabled={busy || !online || !!stale}>
        {t('result.save')}
      </PrimaryButton>
      {isPlayed(match) && (
        <SecondaryButton type="button" disabled={busy || !online || !!stale} onClick={() => window.confirm(t('tournament.clearConfirm')) && clear.mutate(undefined, { onSuccess: goBack })} className="!text-danger">
          {t('tournament.clear')}
        </SecondaryButton>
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
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col gap-3 border-t border-line pt-4">
      <SectionLabel>{t('tournament.move')}</SectionLabel>
      <label className={fieldLabel}>
        {t('gameForm.date')}
        <TextInput type="date" value={date} min={tournament.startsOn} max={tournament.lastDay ?? undefined} onChange={(e) => setDate(e.target.value)} className="[color-scheme:dark]" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={fieldLabel}>
          {t('gameForm.time')}
          <TextInput type="time" value={at} onChange={(e) => setAt(e.target.value)} className="[color-scheme:dark]" />
        </label>
        <label className={fieldLabel}>
          {t('gameForm.venue')}
          <select value={pitch} onChange={(e) => setPitch(Number(e.target.value))} className="h-12 w-full rounded-xl border border-line bg-bg px-4 text-base text-ink outline-none focus:border-accent">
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
