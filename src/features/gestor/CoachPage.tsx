import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { List, rowClass, Section } from '@/components/bits'
import { Choice } from '@/components/Choice'
import { ErrorNotice } from '@/components/ErrorNotice'
import { IconChevron } from '@/components/icons'
import { SecondaryButton } from '@/components/ui'
import { COACH_STATES, type CoachChat, type CoachMessage, type CoachRecord, dollars, type ManagerRole } from '@/data/managers'
import { setCoachState } from '@/data/liveManagers'
import { dayText } from '@/features/tournament/text'
import { euros, monthShort, relativeDay, time, year } from '@/lib/format'
import { useCoachChats, useCoachRecord, useGestorAction } from './hooks'
import { Shell } from './Shell'
import { count, Figure } from './WeekChart'

/** The Coach: its switch, what it costs and what people wrote to it. */
export function CoachPage({ role }: { role: ManagerRole }) {
  const record = useCoachRecord()
  return (
    <Shell page="coach" role={role} query={record}>
      {record.data && (
        <>
          <Switch record={record.data} />
          <Costs record={record.data} />
          <Chats />
        </>
      )}
    </Shell>
  )
}

/** Each one can be undone with a tap, so nothing asks "are you sure?". */
function Switch({ record: { state, dailyMessages } }: { record: CoachRecord }) {
  const { t } = useTranslation()
  const change = useGestorAction(setCoachState)
  return (
    <section className="flex flex-col gap-2">
      <div className="max-w-md">
        <Choice label={t('gestor.coach.switch')} value={state} disabled={change.isPending} onChange={(one) => one !== state && change.mutate(one)} options={COACH_STATES.map((one) => ({ value: one, label: t(`gestor.coach.state.${one}`) }))} />
      </div>
      <p className="m-0 text-sm text-muted">{t(`gestor.coach.stateText.${state}`, { count: dailyMessages })}</p>
      <p role="status" className="m-0 text-sm text-muted empty:hidden">
        {change.isSuccess && t('gestor.coach.switched')}
      </p>
      <ErrorNotice error={change.error} />
    </section>
  )
}

function Costs({ record: { month, months, monthLimit, people } }: { record: CoachRecord }) {
  const { t } = useTranslation()
  const now = months.find((m) => m.month === month) ?? { spent: 0, messages: 0 }
  const before = months.filter((m) => m.month !== month)
  const part = monthLimit > 0 ? Math.min(now.spent / monthLimit, 1) : 1
  return (
    <Section title={t('gestor.coach.costs')}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="max-sm:col-span-2">
          <Figure title={t('gestor.coach.thisMonth')} value={dollars(now.spent)} caption={t('gestor.coach.ofLimit', { limit: dollars(monthLimit) })}>
            <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
              <div className={`h-full rounded-full ${part >= 0.9 ? 'bg-warn' : 'bg-accent'}`} style={{ width: now.spent > 0 ? `max(${part * 100}%, 4px)` : 0 }} />
            </div>
          </Figure>
        </div>
        <Figure title={t('gestor.coach.messagesMonth')} value={count(now.messages)} caption={t('gestor.coach.people', { count: people })} />
        <Figure title={t('gestor.coach.average')} value={now.messages > 0 ? dollars(now.spent / now.messages) : '–'} caption={t('gestor.coach.averageText')} />
      </div>
      {/* The most expensive message there can be has to fit, so it stops a little before. */}
      {monthLimit - now.spent < 15_000 && <p className="m-0 text-sm text-warn-ink">{t('gestor.coach.over')}</p>}
      {before.length > 0 && (
        <>
          <h3 className="m-0 mt-1 text-sm font-semibold text-soft">{t('gestor.coach.before')}</h3>
          <List as="ul">
            {before.map((m) => (
              <li key={m.month} className="flex min-h-11 items-center gap-3 px-3.5 py-2 text-sm">
                <span className="w-20 font-semibold">{`${monthShort(`${m.month}T12:00:00Z`).toLowerCase()} ${year(`${m.month}T12:00:00Z`)}`}</span>
                <span className="flex-1 text-muted">{t('gestor.coach.messages', { count: m.messages })}</span>
                <span className="font-semibold">{dollars(m.spent)}</span>
              </li>
            ))}
          </List>
        </>
      )}
      <p className="m-0 text-sm text-muted">{t('gestor.coach.costsNote')}</p>
    </Section>
  )
}

function Chats() {
  const { t } = useTranslation()
  const chats = useCoachChats()
  const all = chats.data?.pages.flat()
  return (
    <Section title={t('gestor.coach.chats')}>
      <p className="m-0 text-sm text-muted">{t('gestor.coach.chatsText')}</p>
      {all?.length === 0 && <p className="m-0 text-sm text-muted">{t('gestor.coach.noChats')}</p>}
      {all && all.length > 0 && (
        <List as="ul">
          {all.map((chat) => (
            <li key={chat.id}>
              <Chat chat={chat} />
            </li>
          ))}
        </List>
      )}
      <ErrorNotice error={chats.error} />
      {chats.hasNextPage && (
        <SecondaryButton type="button" disabled={chats.isFetchingNextPage} onClick={() => void chats.fetchNextPage()}>
          {t('gestor.coach.more')}
        </SecondaryButton>
      )}
    </Section>
  )
}

/** Closed, its first question. Open, all that was said. */
function Chat({ chat: { lastAt, cost, messages } }: { chat: CoachChat }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const wrong = messages.some((m) => m.result === 'failed') ? 'hasFailed' : messages.some((m) => m.result === 'refused') ? 'hasRefused' : null
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="group">
      <summary className={`${rowClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words text-base font-semibold group-open:line-clamp-1">{messages[0]!.question}</span>
          <span className="mt-0.5 block text-sm text-muted">
            {[`${relativeDay(lastAt)}, ${time(lastAt)}`, t('gestor.coach.messages', { count: messages.length }), dollars(cost)].join(' · ')}
            {wrong && <span className="text-warn-ink"> · {t(`gestor.coach.${wrong}`)}</span>}
          </span>
        </span>
        <IconChevron className="shrink-0 text-muted transition-transform group-open:rotate-90" />
      </summary>
      {open && (
        <ol className="m-0 flex list-none flex-col gap-4 px-3.5 pb-4 pt-2">
          {messages.map((message) => (
            <Message key={message.id} message={message} />
          ))}
        </ol>
      )}
    </details>
  )
}

function Message({ message: { at, question, answer, card, result, cost } }: { message: CoachMessage }) {
  const { t } = useTranslation()
  return (
    <li className="flex flex-col gap-2">
      <div className="max-w-[85%] self-end whitespace-pre-line break-words rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm">
        <span className="sr-only">{t('gestor.coach.person')}: </span>
        {question}
      </div>
      <div className="flex max-w-[92%] flex-col items-start gap-2">
        <span className="sr-only">{t('coach.name')}: </span>
        {answer && <div className="whitespace-pre-line break-words rounded-xl border border-line px-3.5 py-2.5 text-sm">{answer}</div>}
        {result !== 'answered' && <p className="m-0 text-sm text-warn-ink">{t(`gestor.coach.${result}`)}</p>}
        {card && (
          <div className="break-words rounded-xl border border-line px-3.5 py-2.5 text-sm text-soft">
            <strong className="font-semibold text-ink">{t('gestor.coach.card')}.</strong> {cardText(t, card)}
          </div>
        )}
        <span className="text-sm text-muted">
          {relativeDay(at)}, {time(at)} · {dollars(cost)}
        </span>
      </div>
    </li>
  )
}

/** "Jogo novo · Quintas FC · qui 7 jan, 21:00 · Pavilhão Pousos": what was on it, in a line. */
function cardText(t: TFunction, card: Record<string, unknown>): string {
  const word = (name: string) => (typeof card[name] === 'string' ? card[name] : '')
  const day = (value: string) => (/^\d{4}-\d\d-\d\d/.test(value) ? dayText(value.slice(0, 10)) : '')
  const money = (name: string) => (typeof card[name] === 'number' && card[name] > 0 ? euros(card[name]) : '')
  const parts = {
    tournament: () => [t('coach.newTournament'), word('name'), day(word('startsOn')), word('venue')],
    game: () => [t(word('game') === 'training' ? 'coach.newTraining' : 'coach.newGame'), word('team'), `${day(word('date'))}, ${word('time')}`, word('venue'), money('costCents')],
    poll: () => [t('newPoll.title'), word('team'), word('question'), Array.isArray(card.options) ? card.options.join(' / ') : ''],
    cost: () => [t('coach.splitCost'), word('team'), `${day(word('at'))}, ${word('at').slice(11)}`, word('venue'), money('totalCents')],
  }[word('kind')]
  return (parts?.() ?? []).filter(Boolean).join(' · ')
}
