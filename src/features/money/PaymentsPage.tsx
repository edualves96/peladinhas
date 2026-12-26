import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingScreen, Panel, SectionLabel, TabScreen } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { balances, mySummary, paymentTally, type BalanceVM, type UnpaidGameVM } from '@/data/money'
import { useMyTeams, usePayments } from '@/data/queries'
import { NoTeamPage } from '@/features/team/NoTeamPage'
import { TeamSwitcher } from '@/features/team/TeamSwitcher'
import { IS_DEMO } from '@/lib/demoMode'
import { euros, shortDate } from '@/lib/format'
import { DemoPlan } from './DemoPlan'
import { GuestPayments } from './GuestPayments'
import { PaymentLink } from './PaymentLink'

/** Pagamentos: what I owe, games nobody has written down yet, who still owes, and how the others ended. */
export function PaymentsPage() {
  const teams = useMyTeams()
  if (!teams.data) return <LoadingScreen query={teams} />
  return teams.data.length === 0 ? <NoTeamPage tab="money" /> : <WithTeam />
}

function WithTeam() {
  const { t } = useTranslation()
  const money = usePayments()
  if (!money.data) return <LoadingScreen query={money} />
  const { team, payments, unpaid } = money.data
  const open = payments.filter((p) => !paymentTally(p).settled)
  const settled = payments.filter((p) => paymentTally(p).settled)
  const people = balances(payments)

  return (
    <TabScreen
      header={
        <header className="flex items-center justify-between gap-3 px-4 pb-2.5 pt-4">
          <h1 className="m-0 font-display text-[28px] font-bold leading-none lg:text-[32px]">{t('nav.money')}</h1>
          <TeamSwitcher currentId={team.id} name={team.name} />
        </header>
      }
    >
      <Summary {...mySummary(money.data)} />
      <Unpaid games={unpaid} />

      {open.length > 0 && (
        <section aria-labelledby="por-pagar" className="flex flex-col gap-2">
          <SectionLabel id="por-pagar" className="mt-1">
            {t('money.open')}
          </SectionLabel>
          {open.map((p) => (
            <PaymentLink key={p.id} payment={p} />
          ))}
        </section>
      )}

      <GuestPayments />

      {people.length > 0 && <Balances people={people} />}

      {settled.length > 0 && (
        <section aria-labelledby="historico" className="flex flex-col gap-2">
          <SectionLabel id="historico" className="mt-1">
            {t('money.history')}
          </SectionLabel>
          {settled.map((p) => (
            <PaymentLink key={p.id} payment={p} />
          ))}
        </section>
      )}

      {payments.length === 0 && <p className="m-0 text-sm leading-relaxed text-muted">{t('money.empty')}</p>}
      <p className="m-0 text-xs leading-relaxed text-muted">{t('money.trackingOnly')}</p>
      {IS_DEMO && <DemoPlan />}
    </TabScreen>
  )
}

function Summary({ oweCents, claimedCents, owedToMeCents, toConfirm }: ReturnType<typeof mySummary>) {
  const { t } = useTranslation()
  const box = (label: string, cents: number, color: string, note: string | false) => (
    <div className="min-w-0 rounded-[14px] border border-line bg-surface p-3.5">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className={`mt-1 font-display text-[34px] font-bold leading-none ${cents > 0 ? color : 'text-soft'}`}>{euros(cents)}</div>
      {note && <div className="mt-1.5 text-xs leading-snug text-soft">{note}</div>}
    </div>
  )
  return (
    <div className="grid grid-cols-2 gap-2">
      {box(t('money.iOwe'), oweCents, 'text-warn', claimedCents > 0 && t('money.iClaimed', { amount: euros(claimedCents) }))}
      {box(t('money.owedToMe'), owedToMeCents, 'text-accent', toConfirm > 0 && t('money.sayPaid', { count: toConfirm }))}
    </div>
  )
}

/** Started games with no payment. The ones booked without a price stay out of the way, but can be recorded too. */
function Unpaid({ games }: { games: UnpaidGameVM[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const priced = games.filter((g) => g.costCents > 0)
  const free = games.length - priced.length
  if (games.length === 0) return null
  return (
    <section aria-labelledby="por-registar" className="flex flex-col gap-2">
      <SectionLabel id="por-registar" className="mt-1">
        {t('money.unrecorded')}
      </SectionLabel>
      {(all ? games : priced).map((g) => (
        <Link key={g.id} to="/pagamentos/registar/$eventId" params={{ eventId: g.id }} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">
              {t(g.kind === 'game' ? 'teamHome.game' : 'teamHome.training')} · {shortDate(g.startsAt).toLowerCase()}
            </div>
            <div className="mt-0.5 truncate text-xs text-muted">{[g.costCents > 0 ? euros(g.costCents) : t('money.noPrice'), g.venue].join(' · ')}</div>
          </div>
          <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('money.record')}</span>
        </Link>
      ))}
      {free > 0 && !all && (
        <button type="button" onClick={() => setAll(true)} className="h-9 self-start text-[13px] font-semibold text-accent hover:text-accent-hover">
          {t('money.showFree', { count: free })}
        </button>
      )}
    </section>
  )
}

function Balances({ people }: { people: BalanceVM[] }) {
  const { t } = useTranslation()
  return (
    <Panel aria-labelledby="contas" className="!gap-0">
      <SectionLabel id="contas" className="pb-1.5">
        {t('money.balances')}
      </SectionLabel>
      <ul className="m-0 flex list-none flex-col p-0">
        {people.map((p) => (
          <li key={p.key} className="flex items-baseline justify-between gap-3 border-t border-line py-2 text-sm">
            <span className="min-w-0 break-words font-semibold">
              {p.isMe ? t('common.you') : p.name}
              {!p.inTeam && <span className="font-normal text-muted"> · {t(p.found ? 'money.found' : 'money.left')}</span>}
            </span>
            <span className="shrink-0 text-right text-[13px]">
              {p.owesCents > 0 && <span className="block text-warn">{t(p.isMe ? 'money.owesMe' : 'money.owes', { amount: euros(p.owesCents) })}</span>}
              {p.owedCents > 0 && <span className="block text-accent">{t('money.receives', { amount: euros(p.owedCents) })}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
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
    <section aria-labelledby="pag" className="flex flex-col gap-2">
      <SectionLabel id="pag" className="mt-1">
        {t('nav.money')}
      </SectionLabel>
      <Link to="/pagamentos" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
        <div className="min-w-0 flex-1">
          {lines.map((line, i) => (
            <div key={i} className={i === 0 ? 'text-[15px] font-semibold' : 'mt-0.5 text-xs text-muted'}>
              {line}
            </div>
          ))}
        </div>
        <IconChevron className="shrink-0 text-muted" />
      </Link>
    </section>
  )
}
