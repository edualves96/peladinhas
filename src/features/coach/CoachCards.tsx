import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui'
import { answering, type GameVM } from '@/data/games'
import { createTournament } from '@/data/liveTournaments'
import { splitCents, whoShares } from '@/data/money'
import { useGame, useGameAction, usePaymentAction, usePollAction } from '@/data/queries'
import { useTournamentAction } from '@/features/tournament/hooks'
import { Tick } from '@/features/tournament/OwnerScreen'
import { everyWeekday, euros, longDate, year } from '@/lib/format'
import { MIN_PLACES, tournamentCents } from '@/lib/prices'
import { useOnline } from '@/lib/useOnline'
import type { CoachCard, CostCard, GameCard, PollCard, TournamentCard } from '../../../supabase/functions/coach/cards'
import { answer, change, type Item, type Made } from './chat'

// What The Coach prepared. The person sees everything that will be created, and only their tap creates it, with the same
// calls as the app's own forms, so the database checks it all again.

type Answer = Extract<Item, { from: 'coach' }>

interface CardProps<T extends CoachCard> {
  item: Answer
  card: T
  /** They want something different: back to writing. */
  onChange: () => void
}

/** "Quinta, 7 jan", or with the year when it's another one. */
function dayText(day: string): string {
  const noon = `${day}T12:00:00Z`
  return year(noon) === year(new Date()) ? longDate(noon) : `${longDate(noon)} ${year(noon)}`
}

export function CoachCardView({ item, card, onChange }: CardProps<CoachCard>) {
  const { t } = useTranslation()
  if (item.made) return <Done made={item.made} />
  if (item.outcome === 'change') return <p className="m-0 text-[13px] text-muted">{t('coach.changing')}</p>
  if (card.kind === 'tournament') return <NewTournament item={item} card={card} onChange={onChange} />
  if (card.kind === 'game') return <NewGame item={item} card={card} onChange={onChange} />
  if (card.kind === 'poll') return <NewPoll item={item} card={card} onChange={onChange} />
  return <SplitCost item={item} card={card} onChange={onChange} />
}

/** Once it's created: a way to open it. */
function Done({ made: { kind, id } }: { made: Made }) {
  const { t } = useTranslation()
  const className = 'font-semibold text-accent underline underline-offset-4'
  const label = t('coach.openIt')
  return (
    <div role="status" className="flex items-center justify-between gap-3 rounded-[14px] border border-[#3b4a1c] bg-[#18200f] px-3.5 py-3 text-sm text-[#ddf59a]">
      <span>{t(`coach.done.${kind}`)}</span>
      {kind === 'tournament' ? (
        <Link to="/torneios/$id" params={{ id }} className={className}>
          {label}
        </Link>
      ) : kind === 'game' ? (
        <Link to="/jogo/$eventId" params={{ eventId: id }} className={className}>
          {label}
        </Link>
      ) : kind === 'poll' ? (
        <Link to="/sondagem/$pollId" params={{ pollId: id }} className={className}>
          {label}
        </Link>
      ) : (
        <Link to="/pagamentos/$paymentId" params={{ paymentId: id }} className={className}>
          {label}
        </Link>
      )}
    </div>
  )
}

/** The frame of every card. `create` returns what it made, or null when something's still missing. */
function Shell({ item, title, team, rows, button, note, blocked = false, create, onChange, children }: { item: Answer; title: string; team?: string; rows: [label: string, value: ReactNode][]; button: string; note: string; blocked?: boolean; create: () => Promise<Made> | null; onChange: () => void; children?: ReactNode }) {
  const { t } = useTranslation()
  const online = useOnline()

  // Kept in the conversation and not here, so that closing the window halfway doesn't offer to create it twice.
  async function confirm() {
    const making = create()
    if (!making) return
    change(item.id, { saving: true, error: undefined })
    try {
      change(item.id, { made: await making, outcome: 'done', saving: false })
    } catch (error) {
      change(item.id, { error, saving: false })
    }
  }

  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-[14px] border border-accent bg-surface p-3.5">
      <div>
        <h3 className="m-0 font-display text-2xl font-bold leading-none">{title}</h3>
        {team && <div className="mt-1 break-words text-[13px] text-muted">{team}</div>}
      </div>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="m-0 break-words font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {children}
      <ErrorNotice error={item.error} />
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      <div className="flex gap-2">
        <PrimaryButton type="button" disabled={!online || blocked || item.saving} onClick={() => void confirm()} className="flex-1">
          {button}
        </PrimaryButton>
        <SecondaryButton
          type="button"
          disabled={item.saving}
          onClick={() => {
            change(item.id, { outcome: 'change' })
            answer(t('coach.whatToChange'))
            onChange()
          }}
          className="!w-auto"
        >
          {t('coach.change')}
        </SecondaryButton>
      </div>
      <p className="m-0 text-xs leading-snug text-muted">{note}</p>
    </section>
  )
}

function NewTournament({ item, card, onChange }: CardProps<TournamentCard>) {
  const { t } = useTranslation()
  const create = useTournamentAction(createTournament)
  // The same two as in the form, and for the same reasons: the AI never answers them.
  const [minors, setMinors] = useState<'no' | 'yes' | 'unsure' | null>(null)
  const [missing, setMissing] = useState(false)
  const [chosen, setListed] = useState<boolean | null>(null)
  const listed = chosen ?? minors === 'no'
  const { name, venue, address, startsOn, format, teams } = card
  const places = Math.max(teams ?? 0, MIN_PLACES)
  return (
    <Shell
      item={item}
      title={t('coach.newTournament')}
      rows={[
        [t('coach.row.name'), name],
        [t('coach.row.place'), address ? `${venue}, ${address}` : venue],
        [t('coach.row.starts'), dayText(startsOn)],
        [t('coach.row.format'), t(`tournament.formatShort.${format}`)],
      ]}
      button={t('tournament.create')}
      note={t('coach.tournamentNote', { amount: euros(tournamentCents(places)), count: places + (places % 2) })}
      create={() => {
        setMissing(!minors)
        // Said on The Coach's first screen, without which there'd be no card.
        return minors && create.mutateAsync({ name, venue, address, startsOn, format, adult: true, showScorers: minors === 'no', listed }).then((id) => ({ kind: 'tournament', id }))
      }}
      onChange={onChange}
    >
      <div>
        <Choice
          label={t('tournament.minors')}
          value={minors}
          onChange={(value) => {
            setMinors(value)
            setMissing(false)
          }}
          options={[
            { value: 'no', label: t('tournament.minorsNo') },
            { value: 'yes', label: t('tournament.minorsYes') },
            { value: 'unsure', label: t('tournament.minorsUnsure') },
          ]}
        />
        {missing && <ErrorText>{t('tournament.minorsMissing')}</ErrorText>}
      </div>
      <Tick checked={listed} onChange={setListed}>
        {t('tournament.list.show')}
      </Tick>
    </Shell>
  )
}

function NewGame({ item, card, onChange }: CardProps<GameCard>) {
  const { t } = useTranslation()
  const create = useGameAction((api, game: GameCard) => api.createGame(game.teamId, game.game, game, game.weekly))
  const { date, time, weekly, durationMinutes, venue, address, minPlayers, costCents, deadlineHours } = card
  return (
    <Shell
      item={item}
      title={t(card.game === 'game' ? 'coach.newGame' : 'coach.newTraining')}
      team={card.team}
      rows={[
        [t('coach.row.when'), `${dayText(date)}, ${time}`],
        [t('coach.row.repeats'), weekly ? <span className="inline-block first-letter:uppercase">{everyWeekday(`${date}T12:00:00Z`)}</span> : t('coach.once')],
        [t('coach.row.place'), address ? `${venue}, ${address}` : venue],
        [t('coach.row.duration'), t('gameForm.minutes', { count: durationMinutes })],
        [t('coach.row.min'), t('coach.players', { count: minPlayers })],
        [t('coach.row.price'), costCents > 0 ? euros(costCents) : t('game.free')],
        [t('coach.row.deadline'), deadlineHours > 0 ? t('gameForm.deadlineHours', { count: deadlineHours }) : t('gameForm.deadlineStart')],
      ]}
      button={t('gameForm.create')}
      note={t('coach.gameNote')}
      create={() => create.mutateAsync([card]).then((id) => ({ kind: 'game', id }))}
      onChange={onChange}
    />
  )
}

function NewPoll({ item, card, onChange }: CardProps<PollCard>) {
  const { t } = useTranslation()
  const create = usePollAction((api, { teamId, question, options, closesInDays }: PollCard) => api.createPoll(teamId, { question, options, closesInDays }))
  return (
    <Shell
      item={item}
      title={t('newPoll.title')}
      team={card.team}
      rows={[
        [t('newPoll.question'), card.question],
        [
          t('coach.row.options'),
          <ul key="options" className="m-0 flex list-none flex-col gap-0.5 p-0">
            {card.options.map((option) => (
              <li key={option}>{option}</li>
            ))}
          </ul>,
        ],
        [t('newPoll.closes'), t('newPoll.days', { count: card.closesInDays })],
      ]}
      button={t('newPoll.publish')}
      note={t('newPoll.note')}
      create={() => create.mutateAsync([card]).then((id) => ({ kind: 'poll', id }))}
      onChange={onChange}
    />
  )
}

/** The AI only says which game and how much. Who shares it comes from the game as it is now, as in the form. */
function SplitCost({ item, card, onChange }: CardProps<CostCard>) {
  const { t } = useTranslation()
  const detail = useGame(card.eventId)
  const game = detail.data?.game
  if (game?.paymentId) return <Done made={{ kind: 'cost', id: game.paymentId }} />
  // Nobody should be charged from answers that were only kept on this device.
  const checking = detail.isFetching && !detail.isFetchedAfterMount
  if (!game || checking || detail.isError) {
    return (
      <div className="rounded-[14px] border border-line bg-surface p-3.5 text-sm text-soft" role="status">
        {t(detail.isError ? 'app.loadError' : 'app.loading')}
      </div>
    )
  }
  return <SplitGame item={item} card={card} game={game} onChange={onChange} />
}

function SplitGame({ item, card, game, onChange }: CardProps<CostCard> & { game: GameVM }) {
  const { t } = useTranslation()
  const record = usePaymentAction((api, gameId: string, input: Parameters<typeof api.record>[1]) => api.record(gameId, input))
  const payerId = game.players.find((p) => p.isMe)?.id ?? ''
  const { everyone, people, places } = whoShares(game, payerId)
  const each = places > 0 ? splitCents(card.totalCents, Array<number>(places).fill(1)) : [0]
  const [least, most] = [Math.min(...each), Math.max(...each)]
  const names = people.map(({ userId, plays, guests }) => {
    const person = everyone.find((p) => p.id === userId)!
    const name = person.isMe ? t('common.you') : person.name || t('game.formerMember')
    return guests === 0 ? name : plays ? `${name} (${t('coach.withGuests', { count: guests })})` : t('coach.guestsOf', { count: guests, name })
  })
  const state = answering(game)
  const problem = game.cancelled ? 'game_cancelled' : state !== 'started' && state !== 'over' ? 'game_not_started' : !payerId || !people.some((p) => p.userId !== payerId) ? 'nobody_to_split' : card.totalCents < places ? 'bad_expense' : null
  const [day = '', time = ''] = card.at.split(' ')
  return (
    <Shell
      item={item}
      title={t('coach.splitCost')}
      team={card.team}
      rows={[
        [t('coach.row.game'), `${dayText(day)}, ${time} · ${card.venue}`],
        [t('recordPayment.payer'), t('recordPayment.me')],
        [t('coach.row.total'), euros(card.totalCents)],
        ...(places > 0 ? ([[t('coach.row.each'), least === most ? euros(least) : t('coach.either', { least: euros(least), most: euros(most) })], [t('coach.row.who'), names.join(', ')]] as [string, string][]) : []),
      ]}
      button={t('recordPayment.save')}
      note={t('recordPayment.note')}
      blocked={problem !== null}
      create={() => record.mutateAsync([card.eventId, { payerId, totalCents: card.totalCents, people }]).then((id) => ({ kind: 'cost', id }))}
      onChange={onChange}
    >
      {problem && <ErrorText>{t(`errors.${problem}`)}</ErrorText>}
      <Link to="/pagamentos/registar/$eventId" params={{ eventId: card.eventId }} className="text-sm font-semibold text-accent underline underline-offset-4">
        {t('coach.changeWho')}
      </Link>
    </Shell>
  )
}
