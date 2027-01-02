import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Field, labelClass, useFormError } from '@/components/fields'
import { inputClass, optionClass, PrimaryButton, TextInput } from '@/components/ui'
import { isOpen, type GameInput, type GameKind, type GamesVM, type GameVM } from '@/data/games'
import { halfOf, type OpponentInput } from '@/data/matches'
import { isGamePaused } from '@/data/plan'
import { useGame, useGameAction, useGames, useMatchAction, usePastOpponents, useTeamPlan } from '@/data/queries'
import { UnlessPaused } from '@/features/plan/PlanNotice'
import { IS_DEMO } from '@/lib/demoMode'
import { dateValue, euros, eurosText, everyWeekday, parseEuros, time as timeOf } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'

const DAY = 86_400_000

/** Marcar jogo: for the team on screen. */
export function NewGamePage() {
  const { t } = useTranslation()
  const games = useGames()
  if (!games.data) return <LoadingScreen query={games} />
  if (!games.data.role.isStaff) return <NotForYou title={t('gameForm.new')} text={t('gameForm.staffOnly')} />
  const { id } = games.data.team
  return (
    <UnlessPaused teamId={id} title={t('gameForm.new')} back={<FormBackLink />}>
      <GameForm key={id} teamId={id} team={games.data} />
    </UnlessPaused>
  )
}

export function EditGamePage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  const { data: plan } = useTeamPlan(detail.data?.team.id ?? '')
  if (!detail.data) return <LoadingScreen query={detail} gone="game" />
  const { game, role, team } = detail.data
  const title = t(game.kind === 'game' ? 'gameForm.editGame' : 'gameForm.editTraining')
  if (!role.isStaff) return <NotForYou title={title} text={t('gameForm.staffOnly')} />
  if (!isOpen(game)) return <NotForYou title={title} text={t('gameForm.closed')} />
  if (isGamePaused(plan, game.startsAt)) return <NotForYou title={title} text={t('errors.team_paused')} />
  return <GameForm teamId={team.id} game={game} />
}

function NotForYou({ title, text }: { title: string; text: string }) {
  return (
    <DetailScreen header={<FormHeader title={title} />}>
      <Notice tone="warn">{text}</Notice>
    </DetailScreen>
  )
}

function FormBackLink({ gameId }: { gameId?: string }) {
  const { t } = useTranslation()
  const props = { 'aria-label': t('common.back'), className: backLinkClass, children: <BackIcon /> }
  return gameId ? <Link to="/jogo/$eventId" params={{ eventId: gameId }} {...props} /> : <Link to="/" {...props} />
}

const FormHeader = ({ title, gameId }: { title: string; gameId?: string }) => <PageHeader title={title} back={<FormBackLink gameId={gameId} />} />

/** The coming Thursday, the classic day for it. */
function suggestedDate(): string {
  const now = new Date()
  for (let i = 1; i <= 7; i++) {
    const day = new Date(now.getTime() + i * DAY)
    if (everyWeekday(day) === 'todas as quintas') return dateValue(day)
  }
  return dateValue(now)
}

/** A name already used before, to write it with one tap. */
const known = (chosen: boolean) => `min-h-11 max-w-full truncate rounded-xl px-3.5 text-sm ${optionClass(chosen)}`

/** One form for all: with `game` it changes that one, with `team` it makes a new one. */
function GameForm({ game, team, teamId }: { game?: GameVM; team?: GamesVM; teamId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  // A new one starts out like the team's next game: same pitch, hour and price. Not like a tournament's, which someone else chose.
  const own = team?.games.filter((g) => !g.cancelled && !g.tournament)
  const from = game ?? own?.[0]
  const usual = game ?? own?.find((g) => !g.match)

  const [kind, setKind] = useState<GameKind | 'match'>(game?.match ? 'match' : (game?.kind ?? 'game'))
  const isMatch = kind === 'match'
  // Once both teams have a match, who it's against can't change, and the day, time and pitch are for both to agree.
  const linked = game?.match?.linked ?? false
  // On a day of a tournament, the day, the time and the pitch are the organiser's: they go back as they came.
  const day = IS_DEMO ? null : game?.tournament
  const [opponent, setOpponent] = useState<OpponentInput>({ name: game?.match?.opponent ?? '', id: game?.match?.invitedId ?? null })
  const asked = game?.match?.asked?.some((a) => a.status === 'pending') ?? false
  const past = usePastOpponents(teamId, isMatch && !linked).data ?? []
  const [date, setDate] = useState(() => (game ? dateValue(game.startsAt) : suggestedDate()))
  const [[firstDay, lastDay]] = useState(() => [dateValue(new Date()), dateValue(new Date(Date.now() + 365 * DAY))])
  const [time, setTime] = useState(from ? timeOf(from.startsAt) : '21:00')
  const [duration, setDuration] = useState(from ? Math.round((new Date(from.endsAt).getTime() - new Date(from.startsAt).getTime()) / 60_000) : 60)
  // Most teams play every week, so it's on until they have a weekly game.
  const [weekly, setWeekly] = useState(!team?.games.some((g) => g.repeats))
  const [venue, setVenue] = useState(from?.venue.name ?? '')
  const [address, setAddress] = useState(from?.venue.address ?? '')
  // Until they're typed, these two follow the kind: in a match each team brings its own side and pays its half.
  const [typedMin, setMinPlayers] = useState<string | null>(null)
  const [typedPrice, setPrice] = useState<string | null>(null)
  const usualCents = usual?.costCents ?? 5000
  const minPlayers = typedMin ?? (isMatch && !game ? '5' : String(usual?.minPlayers ?? 10))
  const price = typedPrice ?? eurosText(isMatch && !game ? halfOf(usualCents) : usualCents)
  const [deadline, setDeadline] = useState(from?.deadlineHours ?? 24)
  const [scope, setScope] = useState<'one' | 'next'>('one')
  const wrong = useFormError<'opponent' | 'date' | 'time' | 'venue' | 'min' | 'price'>()

  const create = useGameAction((api, input: GameInput, gameKind: GameKind) => api.createGame(teamId, gameKind, input, weekly))
  const update = useGameAction((api, input: GameInput) => api.updateGame(game!.id, input, scope))
  const challenge = useMatchAction((api, input: GameInput) => api.create(teamId, input, opponent))
  const changeMatch = useMatchAction((api, input: GameInput) => api.update(game!.id, input, opponent))
  const saving = [create, update, challenge, changeMatch]
  const busy = saving.some((s) => s.isPending)

  function typeVenue(name: string) {
    setVenue(name)
    // A pitch the team already uses brings its address along, unless another one was typed here.
    const known = team?.venues.find((v) => v.name.toLowerCase() === name.trim().toLowerCase())
    if (known && (!address.trim() || team?.venues.some((v) => v.address === address))) setAddress(known.address)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const costCents = parseEuros(price || '0')
    const min = Number(minPlayers)
    if (isMatch && !linked && opponent.name.trim().length === 1) return wrong.refuse(form, 'opponent', t('match.errorOpponent'))
    if (!date || !time) return wrong.refuse(form, date ? 'time' : 'date', t('gameForm.errorDate'))
    if (venue.trim().length < 2) return wrong.refuse(form, 'venue', t('gameForm.errorVenue'))
    if (!Number.isInteger(min) || min < 2 || min > 30) return wrong.refuse(form, 'min', t('gameForm.errorMin'))
    if (costCents === null || costCents > 100_000) return wrong.refuse(form, 'price', t('gameForm.errorPrice'))
    wrong.clear()
    const input: GameInput = {
      date,
      time,
      durationMinutes: duration,
      venue: venue.trim(),
      address: address.trim(),
      minPlayers: min,
      costCents,
      deadlineHours: deadline,
    }
    const open = (eventId: string) => void navigate({ to: '/jogo/$eventId', params: { eventId }, replace: true })
    if (game) (isMatch ? changeMatch : update).mutate([input], { onSuccess: () => open(game.id) })
    else if (kind === 'match') challenge.mutate([input], { onSuccess: open })
    else create.mutate([input, kind], { onSuccess: open })
  }

  const durations = [60, 90, 120].includes(duration) ? [60, 90, 120] : [duration, 60, 90, 120]
  const deadlines = [0, 2, 6, 12, 24, 48].includes(deadline) ? [0, 2, 6, 12, 24, 48] : [0, 2, 6, 12, 24, 48, deadline].sort((a, b) => a - b)
  const title = game ? t(game.kind === 'game' ? 'gameForm.editGame' : 'gameForm.editTraining') : t('gameForm.new')
  const every = date && everyWeekday(`${date}T12:00:00Z`)

  return (
    <DetailScreen header={<FormHeader title={title} gameId={game?.id} />}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {game?.repeats && (
          <div>
            <Choice
              label={t('gameForm.scope')}
              value={scope}
              onChange={setScope}
              options={[
                { value: 'one', label: t('gameForm.scopeOne') },
                { value: 'next', label: t('gameForm.scopeNext') },
              ]}
            />
            {scope === 'next' && every && time && <p className="m-0 mt-2 text-sm text-muted">{t('gameForm.scopeNote', { every, time })}</p>}
          </div>
        )}
        {!game && (
          <Choice
            label={t('gameForm.kind')}
            value={kind}
            onChange={setKind}
            options={[
              { value: 'game', label: t('teamHome.game') },
              { value: 'training', label: t('teamHome.training') },
              // The demo has no other teams.
              ...(IS_DEMO ? [] : [{ value: 'match' as const, label: t('match.kind') }]),
            ]}
          />
        )}
        {!IS_DEMO && isMatch && !linked && (
          <div className="flex flex-col gap-2">
            <Field label={t('match.opponent')} error={wrong.of('opponent')}>
              {(input) => <TextInput value={opponent.name} onChange={(e) => setOpponent({ name: e.target.value, id: null })} placeholder={t('match.opponentPlaceholder')} maxLength={40} autoComplete="off" {...input} />}
            </Field>
            {past.length > 0 && (
              <div role="group" aria-label={t('match.known')} className="flex flex-wrap gap-2">
                {past.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={p.id === opponent.id}
                    onClick={() => setOpponent({ name: p.name, id: p.id })}
                    className={known(p.id === opponent.id)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            <p className="m-0 text-sm text-muted">{opponent.id && !asked ? t(opponent.id === game?.match?.invitedId ? 'match.invitedText' : 'match.pickedNote', { opponent: opponent.name }) : t(!opponent.name.trim() ? 'match.laterNote' : asked ? 'match.takesBack' : 'match.linkNote')}</p>
          </div>
        )}
        {!IS_DEMO && linked && <Notice>{t('match.editNote', { opponent: opponent.name })}</Notice>}

        {day && <Notice>{t('tournament.day.theirs')}</Notice>}

        {!day && (
          <>
            <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3">
              <Field label={t('gameForm.date')} error={wrong.of('date')}>
                {(input) => <TextInput type="date" value={date} min={firstDay} max={lastDay} onChange={(e) => setDate(e.target.value)} className="px-3! [color-scheme:dark]" {...input} />}
              </Field>
              <Field label={t('gameForm.time')} error={wrong.of('time')}>
                {(input) => <TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} className="px-3! [color-scheme:dark]" {...input} />}
              </Field>
            </div>

            {!game && !isMatch && (
              <label className="flex cursor-pointer min-h-11 items-start gap-3 py-2">
                <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
                <span className="min-w-0">
                  <span className="block text-base">{t('gameForm.weekly')}</span>
                  {weekly && every && time && (
                    <span className="mt-0.5 block text-sm text-muted">{t('gameForm.weeklyNote', { every: every.charAt(0).toUpperCase() + every.slice(1), time })}</span>
                  )}
                </span>
              </label>
            )}

            <Choice label={t('gameForm.duration')} value={duration} onChange={setDuration} options={durations.map((m) => ({ value: m, label: t('gameForm.minutes', { count: m }) }))} />

            <Field label={t('gameForm.venue')} error={wrong.of('venue')}>
              {(input) => <TextInput value={venue} onChange={(e) => typeVenue(e.target.value)} placeholder={t('newTeam.venuePlaceholder')} maxLength={60} autoComplete="off" {...input} />}
            </Field>
            {!!team && team.venues.length > 1 && (
              <div role="group" aria-label={t('gameForm.known')} className="-mt-2 flex flex-wrap gap-2">
                {team.venues.map((v) => (
                  <button
                    key={v.name}
                    type="button"
                    aria-pressed={v.name === venue}
                    onClick={() => {
                      setVenue(v.name)
                      setAddress(v.address)
                    }}
                    className={known(v.name === venue)}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            )}
            <label className={labelClass}>
              {t('gameForm.address')}
              <TextInput value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t('gameForm.addressPlaceholder')} maxLength={160} autoComplete="off" />
            </label>
          </>
        )}

        <div className={`grid grid-cols-2 gap-3 ${wrong.of('min') || wrong.of('price') ? '' : 'items-end'}`}>
          <Field label={t(isMatch ? 'match.min' : 'gameForm.min')} error={wrong.of('min')}>
            {(input) => <TextInput inputMode="numeric" value={minPlayers} onChange={(e) => setMinPlayers(e.target.value.replace(/\D/g, ''))} maxLength={2} {...input} />}
          </Field>
          <Field label={t(day ? 'tournament.day.price' : isMatch ? 'match.price' : 'gameForm.price')} error={wrong.of('price')}>
            {(input) => <TextInput inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={7} {...input} />}
          </Field>
        </div>
        {day && <p className="m-0 -mt-2 text-sm text-muted">{day.entry?.cents ? t('tournament.day.priceEntry', { amount: euros(day.entry.cents) }) : t('tournament.day.priceNote')}</p>}

        <label className={labelClass}>
          {t('gameForm.deadline')}
          <select
            value={deadline}
            onChange={(e) => setDeadline(Number(e.target.value))}
            className={`${inputClass} [color-scheme:dark]`}
          >
            {deadlines.map((h) => (
              <option key={h} value={h}>
                {h === 0 ? t('gameForm.deadlineStart') : t('gameForm.deadlineHours', { count: h })}
              </option>
            ))}
          </select>
          <span className="text-sm font-normal text-muted">{t('gameForm.deadlineNote')}</span>
        </label>

        <ErrorNotice error={saving.find((s) => s.error)?.error} />
        {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
        <PrimaryButton type="submit" disabled={busy || !online}>
          {t(game ? 'gameForm.save' : 'gameForm.create')}
        </PrimaryButton>
      </form>
    </DetailScreen>
  )
}
