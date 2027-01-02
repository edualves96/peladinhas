import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { List, LoadingScreen, plainRowClass, RowArrow, rowClass, RowText, Section, TabScreen, titleClass } from '@/components/bits'
import { smallClass, smallPrimaryClass, textLinkClass } from '@/components/ui'
import { balances, mySummary, paymentTally, type BalanceVM, type UnpaidGameVM } from '@/data/money'
import { useMyTeams, usePayments } from '@/data/queries'
import { PlanCard } from '@/features/plan/PlanCard'
import { NoTeamPage } from '@/features/team/NoTeamPage'
import { TeamSwitcher } from '@/features/team/TeamSwitcher'
import { euros, shortDate } from '@/lib/format'
import { GuestPayments } from './GuestPayments'
import { PaymentLink } from './PaymentLink'

/** Pagamentos: what I owe, games nobody has written down yet, who still owes, and how the others ended. */
export function PaymentsPage() {
  const teams = useMyTeams()
  if (!teams.data) return <LoadingScreen query={teams} tab />
  return teams.data.length === 0 ? <NoTeamPage tab="money" /> : <WithTeam />
}

function WithTeam() {
  const { t } = useTranslation()
  const money = usePayments()
  if (!money.data) return <LoadingScreen query={money} tab />
  const { team, payments, unpaid } = money.data
  const open = payments.filter((p) => !paymentTally(p).settled)
  const settled = payments.filter((p) => paymentTally(p).settled)
  const people = balances(payments)

  return (
    <TabScreen
      header={
        <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
          <h1 className={titleClass}>{t('nav.money')}</h1>
          <TeamSwitcher currentId={team.id} name={team.name} />
        </header>
      }
    >
      <Summary {...mySummary(money.data)} />
      <Unpaid games={unpaid} />

      {open.length > 0 && (
        <Section title={t('money.open')}>
          <List>
            {open.map((p) => (
              <PaymentLink key={p.id} payment={p} />
            ))}
          </List>
        </Section>
      )}

      <GuestPayments />

      {people.length > 0 && <Balances people={people} />}

      {settled.length > 0 && (
        <Section title={t('money.history')}>
          <List>
            {settled.map((p) => (
              <PaymentLink key={p.id} payment={p} />
            ))}
          </List>
        </Section>
      )}

      {payments.length === 0 && <p className="m-0 text-base text-muted">{t('money.empty')}</p>}
      <p className="m-0 text-sm text-muted">{t('money.trackingOnly')}</p>
      <PlanCard teamId={team.id} />
    </TabScreen>
  )
}

function Summary({ oweCents, claimedCents, owedToMeCents, toConfirm }: ReturnType<typeof mySummary>) {
  const { t } = useTranslation()
  const sum = (label: string, cents: number, color: string, note: string | false) => (
    <div className="min-w-0 px-4 py-3.5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="m-0">
        <span className={`font-display text-xl font-bold ${cents > 0 ? color : 'text-soft'}`}>{euros(cents)}</span>
        {note && <span className="mt-1 block text-sm text-soft">{note}</span>}
      </dd>
    </div>
  )
  return (
    <dl className="m-0 grid grid-cols-2 divide-x divide-line rounded-xl border border-line bg-surface">
      {sum(t('money.iOwe'), oweCents, 'text-warn', claimedCents > 0 && t('money.iClaimed', { amount: euros(claimedCents) }))}
      {sum(t('money.owedToMe'), owedToMeCents, 'text-accent', toConfirm > 0 && t('money.sayPaid', { count: toConfirm }))}
    </dl>
  )
}

/** Started games with no payment. The ones booked without a price stay out of the way, but can be recorded too. */
function Unpaid({ games }: { games: UnpaidGameVM[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const priced = games.filter((g) => g.costCents > 0)
  const free = games.length - priced.length
  const shown = all ? games : priced
  if (games.length === 0) return null
  return (
    <Section title={t('money.unrecorded')}>
      {shown.length > 0 && (
        <List>
          {shown.map((g) => (
            <Link key={g.id} to="/pagamentos/registar/$eventId" params={{ eventId: g.id }} className={rowClass}>
              <RowText title={`${t(g.kind === 'game' ? 'teamHome.game' : 'teamHome.training')} · ${shortDate(g.startsAt).toLowerCase()}`}>{[g.costCents > 0 ? euros(g.costCents) : t('money.noPrice'), g.venue].join(' · ')}</RowText>
              <span className={`${shown.length === 1 ? smallPrimaryClass : smallClass} shrink-0`}>{t('money.record')}</span>
            </Link>
          ))}
        </List>
      )}
      {free > 0 && !all && (
        <button type="button" onClick={() => setAll(true)} className={`${textLinkClass} -my-2 self-start`}>
          {t('money.showFree', { count: free })}
        </button>
      )}
    </Section>
  )
}

function Balances({ people }: { people: BalanceVM[] }) {
  const { t } = useTranslation()
  return (
    <Section title={t('money.balances')}>
      <List as="ul">
        {people.map((p) => (
          <li key={p.key} className={plainRowClass}>
            <RowText title={p.isMe ? t('common.you') : p.name}>{!p.inTeam && t(p.found ? 'money.found' : 'money.left')}</RowText>
            <span className="shrink-0 text-right text-sm font-semibold">
              {p.owesCents > 0 && <span className="block text-warn">{t(p.isMe ? 'money.owesMe' : 'money.owes', { amount: euros(p.owesCents) })}</span>}
              {p.owedCents > 0 && <span className="block text-accent">{t('money.receives', { amount: euros(p.owedCents) })}</span>}
            </span>
          </li>
        ))}
      </List>
    </Section>
  )
}

/** On Início: only when there's something left for me to do. */
export function MoneyCard() {
  const { t } = useTranslation()
  const { data } = usePayments()
  if (!data) return null
  const { oweCents, toConfirm, toRecord } = mySummary(data)
  const lines = [
    oweCents > 0 && t('money.youOwe', { amount: euros(oweCents) }),
    toConfirm > 0 && t('money.sayPaid', { count: toConfirm }),
    toRecord > 0 && t('money.gamesToRecord', { count: toRecord }),
  ].filter(Boolean)
  if (lines.length === 0) return null
  return (
    <Section title={t('nav.money')}>
      <List>
        <Link to="/pagamentos" className={rowClass}>
          <RowText title={lines[0]}>{lines.slice(1).join(' · ')}</RowText>
          <RowArrow />
        </Link>
      </List>
    </Section>
  )
}
