import { Navigate, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { DetailScreen, List, LoadingScreen, Notice, PageHeader, Panel, Section, titleClass } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { focusWrong, useField } from '@/components/fields'
import { IconMinus, IconPlus } from '@/components/icons'
import { ErrorText, inputClass, PrimaryButton, SecondaryButton, stepClass, TextInput } from '@/components/ui'
import { answering, type GameVM, type PlayerVM } from '@/data/games'
import { MAX_GUESTS_EACH, splitCents, whoShares, type PaymentInput } from '@/data/money'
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
  if (!detail.data) return <LoadingScreen query={detail} gone="game" />
  const { game, role } = detail.data
  // Also where it goes after saving, and if someone else records it meanwhile.
  if (game.paymentId) return <Navigate to="/pagamentos/$paymentId" params={{ paymentId: game.paymentId }} replace />
  const state = answering(game)
  return (
    <DetailScreen header={<PageHeader where={t('recordPayment.title')} back={<PaymentsBackLink />} />}>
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
  const [error, setError] = useState<{ at: 'price' | 'people'; text: string } | null>(null)
  const priceField = useField(error?.at === 'price' && error.text)

  const { everyone, friends, playsOf, guestsOf, people, places } = whoShares(game, payerId, plays, guests)
  const inIt = (p: PlayerVM) => p.status === 'going' || friends.some((g) => g.addedBy?.id === p.id)

  const groups = [
    { label: t('recordPayment.went'), people: everyone.filter(inIt) },
    // Someone who left without playing has nothing to do with it.
    { label: t('recordPayment.others'), people: members.filter((p) => !inIt(p)) },
  ]
  const totalCents = parseEuros(price)
  const each = totalCents && places > 0 ? splitCents(totalCents, Array<number>(places).fill(1)) : null
  const [least, most] = each ? [Math.min(...each), Math.max(...each)] : [0, 0]

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const refusePrice = (text: string) => {
      setError({ at: 'price', text })
      focusWrong(form)
    }
    if (totalCents === null || totalCents < 1 || totalCents > 100_000) return refusePrice(t('recordPayment.errorPrice'))
    if (!people.some((p) => p.userId !== payerId)) return setError({ at: 'people', text: t('errors.nobody_to_split') })
    if (totalCents < places) return refusePrice(t('errors.bad_expense'))
    setError(null)
    record.mutate([{ payerId, totalCents, people }], { onSuccess: (paymentId) => void navigate({ to: '/pagamentos/$paymentId', params: { paymentId }, replace: true }) })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div>
        <h1 className={titleClass}>{t('money.pitch', { when: longDate(game.startsAt).toLowerCase() })}</h1>
        <p className="m-0 mt-1 break-words text-base text-muted">{[game.tournament?.name ?? t(game.kind === 'game' ? 'teamHome.game' : 'teamHome.training'), time(game.startsAt), game.venue.name].join(' · ')}</p>
      </div>

      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-end gap-3">
          <label className="flex min-w-0 flex-col gap-2 text-sm font-semibold text-soft">
            {t(game.tournament ? 'tournament.day.price' : 'recordPayment.price')}
            <TextInput inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={7} autoComplete="off" {...priceField.input} />
          </label>
          {role.isStaff ? (
            <label className="flex min-w-0 flex-col gap-2 text-sm font-semibold text-soft">
              {t('recordPayment.payer')}
              <select
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className={`${inputClass} px-3! [color-scheme:dark]`}
              >
                {members.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.isMe ? t('recordPayment.me') : p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="flex min-w-0 flex-col gap-2 text-sm font-semibold text-soft">
              {t('recordPayment.payer')}
              <div className="flex h-12 items-center text-base text-ink">{t('recordPayment.me')}</div>
            </div>
          )}
        </div>
        {priceField.error}
      </div>

      {groups.map(
        ({ label, people: list }) =>
          list.length > 0 && (
            <Section key={label} title={label}>
              <List as="ul">
                {list.map((p) => (
                  <Person key={p.id} player={p} plays={playsOf(p)} guests={guestsOf(p)} onPlays={(on) => setPlays((all) => ({ ...all, [p.id]: on }))} onGuests={(n) => setGuests((all) => ({ ...all, [p.id]: n }))} />
                ))}
              </List>
            </Section>
          ),
      )}

      <Panel as="div">
        <div role="status">
          <p className="m-0 text-sm text-muted">{t('recordPayment.places', { count: places })}</p>
          {each && <p className="m-0 font-display text-xl font-bold">{least === most ? t('recordPayment.each', { amount: euros(least) }) : t('recordPayment.eachAbout', { least: euros(least), most: euros(most) })}</p>}
        </div>
        <p className="m-0 text-sm text-muted">{t(IS_DEMO ? 'recordPayment.demoNote' : 'recordPayment.note')}</p>
      </Panel>

      {error?.at === 'people' ? <ErrorText>{error.text}</ErrorText> : <ErrorNotice error={record.error} />}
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
  return (
    <li className="flex min-h-14 items-center gap-1 pl-3.5 pr-1">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5">
        <input type="checkbox" checked={plays} onChange={(e) => onPlays(e.target.checked)} className="h-5 w-5 shrink-0 accent-accent" />
        <span className={`min-w-0 break-words text-base ${plays || guests > 0 ? '' : 'text-soft'}`}>{name}</span>
      </label>
      <div role="group" aria-label={t('recordPayment.guestsOf', { name })} className="flex shrink-0 items-center">
        {guests > 0 && (
          <>
            <button type="button" aria-label={t('recordPayment.lessGuests')} onClick={() => onGuests(guests - 1)} className={stepClass}>
              <IconMinus size={16} />
            </button>
            <span className="text-sm">{t('recordPayment.guests', { count: guests })}</span>
          </>
        )}
        <button type="button" aria-label={t('recordPayment.moreGuests')} disabled={guests >= MAX_GUESTS_EACH} onClick={() => onGuests(guests + 1)} className={guests > 0 ? stepClass : `${stepClass} w-auto! gap-0.5 px-2.5 text-sm`}>
          <IconPlus size={16} />
          {guests === 0 && t('recordPayment.guest')}
        </button>
      </div>
    </li>
  )
}
