import { Navigate, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { DetailScreen, LoadingScreen, Notice, PageHeader, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconMinus, IconPlus } from '@/components/icons'
import { ErrorText, PrimaryButton, SecondaryButton, TextInput } from '@/components/ui'
import { answering, type GameVM, type PlayerVM } from '@/data/games'
import { MAX_GUESTS_EACH, splitCents, type PaymentInput } from '@/data/money'
import { useGame, usePaymentAction } from '@/data/queries'
import type { Role } from '@/data/teams'
import { IS_DEMO } from '@/lib/demoMode'
import { euros, eurosText, longDate, parseEuros, time } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { PaymentsBackLink } from './PaymentPage'

/** "Paguei eu": what one game cost, who paid it, and who shares it. */
export function RecordPaymentPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const detail = useGame(eventId)
  if (!detail.data) return <LoadingScreen query={detail} />
  const { game, role } = detail.data
  // Also where it goes after saving, and if someone else records it meanwhile.
  if (game.paymentId) return <Navigate to="/pagamentos/$paymentId" params={{ paymentId: game.paymentId }} replace />
  const state = answering(game)
  return (
    <DetailScreen header={<PageHeader title={t('recordPayment.title')} back={<PaymentsBackLink />} />}>
      {state === 'started' || state === 'over' ? <RecordForm game={game} role={role} checking={detail.isFetching && !detail.isFetchedAfterMount} retry={detail.isError ? () => void detail.refetch() : undefined} /> : <Notice tone="warn">{t(game.cancelled ? 'errors.game_cancelled' : 'errors.game_not_started')}</Notice>}
    </DetailScreen>
  )
}

/**
 * Nobody should be charged from old answers, so nothing is saved from the copy kept on this device:
 * `checking` while the current one is on its way, `retry` when it didn't come.
 */
function RecordForm({ game, role, checking, retry }: { game: GameVM; role: Role; checking: boolean; retry?: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const online = useOnline() || IS_DEMO
  const record = usePaymentAction((api, input: PaymentInput) => api.record(game.id, input))
  const members = game.players.filter((p) => p.name)
  const [payerId, setPayerId] = useState(members.find((p) => p.isMe)?.id ?? '')
  const [price, setPrice] = useState(game.costCents > 0 ? eurosText(game.costCents) : '')
  // Only what was changed by hand. The rest follows the answers and the guests of the game.
  const [plays, setPlays] = useState<Readonly<Record<string, boolean>>>({})
  const [guests, setGuests] = useState<Readonly<Record<string, number>>>({})
  const [error, setError] = useState<string | null>(null)

  const playsOf = (p: PlayerVM) => plays[p.id] ?? p.status === 'going'
  // A player found nearby pays their own part. Someone's friend is paid for by who brought them, or by
  // whoever paid the pitch when that person has left the team.
  const found = game.guests.flatMap((g): PlayerVM[] => (g.playerId ? [{ id: g.playerId, name: g.name, initials: g.initials, position: null, isMe: false, isCaptain: false, status: 'going', late: false }] : []))
  const friends = game.guests.filter((g) => !g.playerId)
  const everyone = [...game.players, ...found.filter((f) => !game.players.some((p) => p.id === f.id))]
  const guestsOf = (p: PlayerVM) => guests[p.id] ?? Math.min(MAX_GUESTS_EACH, friends.filter((g) => (g.addedBy ? g.addedBy.id === p.id : p.id === payerId)).length)
  const inIt = (p: PlayerVM) => p.status === 'going' || friends.some((g) => g.addedBy?.id === p.id)

  const groups = [
    { label: t('recordPayment.went'), people: everyone.filter(inIt) },
    // Someone who left without playing has nothing to do with it.
    { label: t('recordPayment.others'), people: members.filter((p) => !inIt(p)) },
  ]
  const people = everyone.map((p) => ({ userId: p.id, plays: playsOf(p), guests: guestsOf(p) })).filter((p) => p.plays || p.guests > 0)
  const places = people.reduce((n, p) => n + Number(p.plays) + p.guests, 0)
  const totalCents = parseEuros(price)
  const each = totalCents && places > 0 ? splitCents(totalCents, Array<number>(places).fill(1)) : null
  const [least, most] = each ? [Math.min(...each), Math.max(...each)] : [0, 0]

  function submit(event: FormEvent) {
    event.preventDefault()
    if (totalCents === null || totalCents < 1 || totalCents > 100_000) return setError(t('recordPayment.errorPrice'))
    if (!people.some((p) => p.userId !== payerId)) return setError(t('errors.nobody_to_split'))
    if (totalCents < places) return setError(t('errors.bad_expense'))
    setError(null)
    record.mutate([{ payerId, totalCents, people }], { onSuccess: (paymentId) => void navigate({ to: '/pagamentos/$paymentId', params: { paymentId }, replace: true }) })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div>
        <h1 className="m-0 font-display text-[30px] font-bold leading-[1.05]">{t('money.pitch', { when: longDate(game.startsAt).toLowerCase() })}</h1>
        <div className="mt-1.5 text-[13px] text-muted">{[game.tournament?.name ?? t(game.kind === 'game' ? 'teamHome.game' : 'teamHome.training'), time(game.startsAt), game.venue.name].join(' · ')}</div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-end gap-3">
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-soft">
          {t(game.tournament ? 'tournament.day.price' : 'recordPayment.price')}
          <TextInput inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={7} autoComplete="off" />
        </label>
        {role.isStaff ? (
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-soft">
            {t('recordPayment.payer')}
            <select
              value={payerId}
              onChange={(e) => setPayerId(e.target.value)}
              className="h-12 w-full rounded-xl border border-line bg-bg px-3.5 text-base text-ink outline-none [color-scheme:dark] focus:border-accent"
            >
              {members.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.isMe ? t('recordPayment.me') : p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-soft">
            {t('recordPayment.payer')}
            <div className="flex h-12 items-center rounded-xl border border-line px-4 text-base text-ink">{t('recordPayment.me')}</div>
          </div>
        )}
      </div>

      {groups.map(
        ({ label, people: list }) =>
          list.length > 0 && (
            <section key={label} className="flex flex-col gap-1.5">
              <SectionLabel>{label}</SectionLabel>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {list.map((p) => (
                  <Person key={p.id} player={p} plays={playsOf(p)} guests={guestsOf(p)} onPlays={(on) => setPlays((all) => ({ ...all, [p.id]: on }))} onGuests={(n) => setGuests((all) => ({ ...all, [p.id]: n }))} />
                ))}
              </ul>
            </section>
          ),
      )}

      <div className="rounded-[14px] border border-line bg-surface p-3.5" role="status">
        <div className="text-sm text-soft">{t('recordPayment.places', { count: places })}</div>
        {each && <div className="font-display text-[30px] font-bold leading-tight">{least === most ? t('recordPayment.each', { amount: euros(least) }) : t('recordPayment.eachAbout', { least: euros(least), most: euros(most) })}</div>}
        <div className="mt-1 text-xs leading-snug text-muted">{t(IS_DEMO ? 'recordPayment.demoNote' : 'recordPayment.note')}</div>
      </div>

      {error ? <ErrorText>{error}</ErrorText> : <ErrorNotice error={record.error} />}
      {!online && <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>}
      {online && retry && (
        <div className="flex flex-col gap-2">
          <ErrorText>{t('app.loadError')}</ErrorText>
          <SecondaryButton type="button" onClick={retry} disabled={checking}>
            {t('profile.retry')}
          </SecondaryButton>
        </div>
      )}
      <PrimaryButton type="submit" disabled={!online || checking || !!retry || record.isPending}>
        {t('recordPayment.save')}
      </PrimaryButton>
    </form>
  )
}

function Person({ player: p, plays, guests, onPlays, onGuests }: { player: PlayerVM; plays: boolean; guests: number; onPlays: (on: boolean) => void; onGuests: (n: number) => void }) {
  const { t } = useTranslation()
  const name = p.isMe ? t('common.you') : p.name || t('game.formerMember')
  const step = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-soft hover:bg-line hover:text-ink disabled:opacity-40'
  return (
    <li className={`flex min-h-12 items-center gap-2 rounded-xl border bg-surface pl-3 pr-1.5 ${plays || guests > 0 ? 'border-muted' : 'border-line'}`}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5">
        <input type="checkbox" checked={plays} onChange={(e) => onPlays(e.target.checked)} className="h-5 w-5 shrink-0 accent-[#C8F03C]" />
        <span className={`min-w-0 break-words text-[15px] font-semibold ${plays || guests > 0 ? '' : 'text-muted'}`}>{name}</span>
      </label>
      <div role="group" aria-label={t('recordPayment.guestsOf', { name })} className="flex shrink-0 items-center">
        {guests > 0 && (
          <>
            <button type="button" aria-label={t('recordPayment.lessGuests')} onClick={() => onGuests(guests - 1)} className={step}>
              <IconMinus size={16} />
            </button>
            <span className="text-[13px] font-semibold">{t('recordPayment.guests', { count: guests })}</span>
          </>
        )}
        <button type="button" aria-label={t('recordPayment.moreGuests')} disabled={guests >= MAX_GUESTS_EACH} onClick={() => onGuests(guests + 1)} className={guests > 0 ? step : `${step} !w-auto gap-0.5 px-2 text-xs font-semibold`}>
          <IconPlus size={16} />
          {guests === 0 && t('recordPayment.guest')}
        </button>
      </div>
    </li>
  )
}
