import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { DetailScreen, GoneScreen, List, LoadingScreen, PageHeader, RowArrow, rowClass, RowText, Section, titleClass, Todo } from '@/components/bits'
import { textLinkClass } from '@/components/ui'
import type { GuestPaymentVM } from '@/data/players'
import { useClaim, useGuestPayments, useReadAlerts } from '@/data/queries'
import { euros, longDate, shortDate, time } from '@/lib/format'
import { MyPart, PaymentsBackLink } from './PaymentPage'

// The pitch money of games where I was found: my own part, and nothing about anyone else's.

export function GuestPaymentLink({ payment: p }: { payment: GuestPaymentVM }) {
  const { t } = useTranslation()
  const { waiting } = useClaim(p.id)
  return (
    <Link to="/pagamentos/$paymentId" params={{ paymentId: p.id }} className={rowClass}>
      <RowText title={t('money.pitch', { when: shortDate(p.startsAt).toLowerCase() })} className={p.status === 'confirmed' ? 'text-soft' : ''}>
        {p.status === 'confirmed' ? t('money.status.confirmed') : <Todo>{p.status === 'owed' ? t('money.youOwe', { amount: euros(p.amountCents) }) : t(waiting ? 'money.unsent' : 'money.status.claimed_paid')}</Todo>}
        {` · ${p.team} · ${t('money.payerIs', { name: p.payer })}`}
      </RowText>
      <RowArrow />
    </Link>
  )
}

/** For Início (only what I still owe) and Pagamentos (all of them). */
export function GuestPayments({ onlyOwed = false }: { onlyOwed?: boolean }) {
  const { t } = useTranslation()
  const payments = (useGuestPayments().data ?? []).filter((p) => !onlyOwed || p.status === 'owed')
  if (payments.length === 0) return null
  return (
    <Section title={t('money.otherTeams')}>
      <List>
        {payments.map((p) => (
          <GuestPaymentLink key={p.id} payment={p} />
        ))}
      </List>
    </Section>
  )
}

export function GuestPaymentPage({ paymentId }: { paymentId: string }) {
  const { t } = useTranslation()
  const payments = useGuestPayments()
  useReadAlerts({ paymentId })
  if (!payments.data) return <LoadingScreen query={payments} />
  const p = payments.data.find((x) => x.id === paymentId)
  // Gone: someone deleted it, maybe me just now.
  if (!p) return payments.isFetching ? <LoadingScreen /> : <GoneScreen what="payment" />
  return (
    <DetailScreen header={<PageHeader where={`${t('money.title')} · ${p.team}`} back={<PaymentsBackLink />} />}>
      <div>
        <h1 className={titleClass}>{t('money.pitch', { when: longDate(p.startsAt).toLowerCase() })}</h1>
        <p className="m-0 mt-1 text-base text-muted">{t('money.payerIs', { name: p.payer })}</p>
        <Link to="/jogo/$eventId" params={{ eventId: p.gameId }} className={`${textLinkClass} -mb-2`}>
          {[t(p.kind === 'game' ? 'teamHome.game' : 'teamHome.training'), time(p.startsAt), p.venue].join(' · ')}
        </Link>
      </div>
      <MyPart paymentId={p.id} payer={{ name: p.payer, inTeam: true }} amountCents={p.amountCents} status={p.status} />
      <p className="m-0 text-sm text-muted">{t('money.trackingOnly')}</p>
    </DetailScreen>
  )
}
