import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice, Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconCheck, IconMinus, IconPlus } from '@/components/icons'
import { ErrorText, PrimaryButton, TextInput } from '@/components/ui'
import { requestTournament, setPrizes } from '@/data/liveTournaments'
import { hasBegun, isOpenTournament, MAX_PRIZES, MAX_TEAMS, placesFrom, tournamentCents, type MyTournamentVM } from '@/data/tournaments'
import { planDay } from '@/features/plan/text'
import { euros, relativeDay } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { ListedTick } from './Listed'
import { NeedsOnline, OwnerScreen, Tick } from './OwnerScreen'
import { placeText } from './text'

/** What it costs, and asking for it. Until the app takes payments, someone from 5aside gets in touch and publishes it. */
export function PublishPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.step.publishTitle')}>
      {(tournament) => <Publish key={`${tournament.request?.id} ${tournament.code}`} tournament={tournament} />}
    </OwnerScreen>
  )
}

const step = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-soft hover:border-muted hover:text-ink disabled:opacity-40'

function Publish({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const { id, teams, state, request, code, lastDay } = tournament
  const paid = code ? tournament.places : 0
  const sizes = placesFrom(teams.length).filter((n) => n > paid)
  const [chosen, setChosen] = useState(request?.places ?? sizes[0] ?? MAX_TEAMS)
  // Teams may have been added since.
  const places = sizes.includes(chosen) ? chosen : (sizes[0] ?? MAX_TEAMS)
  const [consent, setConsent] = useState(false)
  const [missing, setMissing] = useState(false)
  const ask = useTournamentAction(() => requestTournament(id, places, consent))
  const cents = tournamentCents(places) - (code ? tournamentCents(paid) : 0)
  const asked = request?.places === places
  const at = sizes.indexOf(places)
  // More places are only useful while teams can still come in.
  const canAsk = isOpenTournament(state) && sizes.length > 0 && !(code && tournament.matches.some(hasBegun))

  function submit(event: FormEvent) {
    event.preventDefault()
    setMissing(!consent)
    if (consent) ask.mutate(undefined)
  }

  return (
    <>
      {request && (canAsk || !code) && <Notice>{t(code ? 'tournament.askedMoreText' : 'tournament.askedText', { amount: euros(request.cents), places: request.places, when: relativeDay(request.createdAt) })}</Notice>}
      {code && (
        <div>
          <h2 className="m-0 font-display text-[34px] font-bold leading-none">{t('tournament.step.publishedTitle')}</h2>
          <p className="m-0 mt-2 text-sm leading-relaxed text-soft">{t('tournament.publishedText', { places: paid, day: planDay(lastDay!) })}</p>
        </div>
      )}
      {!code && teams.length < 2 && <Notice tone="warn">{t('errors.too_few_teams')}</Notice>}
      {!code && teams.length >= 2 && tournament.matches.length === 0 && <Notice tone="warn">{t('tournament.publishNoMatches')}</Notice>}
      {!canAsk && !code && <Notice tone="warn">{t(`tournament.stateText.${state as 'cancelled'}`)}</Notice>}
      {canAsk && (
        <Panel aria-labelledby="quantas">
          <SectionLabel id="quantas">{t(code ? 'tournament.morePlaces' : 'tournament.howMany')}</SectionLabel>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button type="button" aria-label={t('tournament.fewer')} disabled={at <= 0} onClick={() => setChosen(sizes[at - 1]!)} className={step}>
                <IconMinus />
              </button>
              <span aria-live="polite" className="min-w-24 text-center text-[15px] font-bold leading-tight">
                {t('tournament.upTo', { count: places })}
              </span>
              <button type="button" aria-label={t('tournament.moreTeams')} disabled={at >= sizes.length - 1} onClick={() => setChosen(sizes[at + 1]!)} className={step}>
                <IconPlus />
              </button>
            </div>
            <span className="font-display text-[44px] font-bold leading-none">{euros(cents)}</span>
          </div>
          <p className="m-0 text-xs leading-snug text-muted">{t('tournament.priceText')}</p>
          {!code && (
            <ul className="m-0 flex list-none flex-col gap-1.5 border-t border-line p-0 pt-3 text-sm leading-snug">
              {(['page', 'results', 'months', 'once'] as const).map((what) => (
                <li key={what} className="flex gap-2">
                  <IconCheck size={18} className="shrink-0 text-accent" />
                  {t(`tournament.included.${what}`)}
                </li>
              ))}
            </ul>
          )}
          {!code && <ListedTick tournament={tournament} />}
          {!asked && (
            <form onSubmit={submit} noValidate className="flex flex-col gap-3 border-t border-line pt-3">
              <Tick
                checked={consent}
                onChange={(on) => {
                  setConsent(on)
                  setMissing(false)
                }}
              >
                {t(code ? 'tournament.consentMore' : 'tournament.consent')}
              </Tick>
              {missing ? <ErrorText>{t('errors.no_consent')}</ErrorText> : <ErrorNotice error={ask.error} />}
              <NeedsOnline />
              <PrimaryButton type="submit" disabled={ask.isPending || !online || teams.length < 2}>
                {t(request ? 'tournament.askChange' : code ? 'tournament.askMore' : 'tournament.ask')}
              </PrimaryButton>
            </form>
          )}
          <p className="m-0 text-center text-xs leading-relaxed text-muted">{t(code ? 'tournament.askNoteMore' : 'tournament.askNote')}</p>
        </Panel>
      )}
    </>
  )
}

/** What each place wins. Only words: 5aside doesn't hold or hand out anything. */
export function PrizesPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.step.prizes')}>
      {(tournament) => (isOpenTournament(tournament.state) ? <PrizesForm tournament={tournament} /> : <Notice tone="warn">{t(`tournament.stateText.${tournament.state}`)}</Notice>)}
    </OwnerScreen>
  )
}

function PrizesForm({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline()
  const [prizes, setList] = useState(() => Array.from({ length: Math.max(3, tournament.prizes.length) }, (_, i) => tournament.prizes[i] ?? ''))
  const save = useTournamentAction(() => setPrizes(tournament.id, prizes))
  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate(undefined, { onSuccess: () => void navigate({ to: '/torneios/$id', params: { id: tournament.id }, replace: true }) })
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <p className="m-0 text-sm leading-relaxed text-soft">{t('tournament.prizesText')}</p>
      {prizes.map((prize, i) => (
        <label key={i} className="flex items-center gap-3">
          <span className="w-10 shrink-0 text-center font-display text-[26px] font-bold leading-none text-accent">{placeText(i + 1)}</span>
          <TextInput value={prize} onChange={(e) => setList(prizes.map((p, j) => (j === i ? e.target.value : p)))} aria-label={t('tournament.prizeFor', { place: placeText(i + 1) })} placeholder={i === 0 ? t('tournament.prizeExample') : undefined} maxLength={80} autoComplete="off" />
        </label>
      ))}
      {prizes.length < MAX_PRIZES && (
        <button type="button" onClick={() => setList([...prizes, ''])} className="inline-flex h-11 items-center gap-1 self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
          <IconPlus size={16} />
          {t('tournament.anotherPrize')}
        </button>
      )}
      <ErrorNotice error={save.error} />
      <NeedsOnline />
      <PrimaryButton type="submit" disabled={save.isPending || !online}>
        {t('tournament.save')}
      </PrimaryButton>
    </form>
  )
}
