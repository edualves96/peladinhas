import { Link, Navigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { DetailScreen, LoadingScreen, PageHeader, SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import type { GuestPaymentVM } from '@/data/players'
import { useClaim, useGuestPayments, useReadAlerts } from '@/data/queries'
import { euros, longDate, shortDate, time } from '@/lib/format'
import { MyPart, PaymentsBackLink } from './PaymentPage'

// The pitch money of games where I was found: my own part, and nothing about anyone else's.

export function GuestPaymentLink({ payment: p }: { payment: GuestPaymentVM }) {
  const { t } = useTranslation()
  const { waiting } = useClaim(p.id)
  return (
    <Link to="/pagamentos/$paymentId" params={{ paymentId: p.id }} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
      <div className="min-w-0 flex-1">
        <div className={`text-[15px] font-semibold ${p.status === 'confirmed' ? 'text-soft' : ''}`}>{t('money.pitch', { when: shortDate(p.startsAt).toLowerCase() })}</div>
        <div className="mt-0.5 break-words text-xs text-muted">{[p.team, t('money.payerIs', { name: p.payer })].join(' · ')}</div>
      </div>
      {p.status === 'owed' ? (
        <span className="shrink-0 rounded-full bg-warn px-2.5 py-1 text-xs font-bold text-bg">{t('money.youOwe', { amount: euros(p.amountCents) })}</span>
      ) : (
        <span className={`shrink-0 text-xs font-semibold ${p.status === 'confirmed' ? 'text-accent' : 'text-warn'}`}>{t(waiting ? 'money.unsent' : `money.status.${p.status}`)}</span>
      )}
      <IconChevron className="shrink-0 text-muted" />
    </Link>
  )
}

/** For Início (only what I still owe) and Pagamentos (all of them). */
export function GuestPayments({ onlyOwed = false }: { onlyOwed?: boolean }) {
  const { t } = useTranslation()
  const payments = (useGuestPayments().data ?? []).filter((p) => !onlyOwed || p.status === 'owed')
  if (payments.length === 0) return null
  return (
    <section aria-labelledby="outras" className="flex flex-col gap-2">
      <SectionLabel id="outras" className="mt-1">
        {t('money.otherTeams')}
      </SectionLabel>
      {payments.map((p) => (
        <GuestPaymentLink key={p.id} payment={p} />
      ))}
    </section>
  )
}

export function GuestPaymentPage({ paymentId }: { paymentId: string }) {
  const { t } = useTranslation()
  const payments = useGuestPayments()
  useReadAlerts({ paymentId })
  if (!payments.data) return <LoadingScreen query={payments} />
  const p = payments.data.find((x) => x.id === paymentId)
  // Gone: someone deleted it, maybe me just now.
  if (!p) return payments.isFetching ? <LoadingScreen /> : <Navigate to="/pagamentos" replace />
  return (
    <DetailScreen header={<PageHeader title={`${t('money.title')} · ${p.team}`} back={<PaymentsBackLink />} />}>
      <div>
        <h1 className="m-0 font-display text-[30px] font-bold leading-[1.05]">{t('money.pitch', { when: longDate(p.startsAt).toLowerCase() })}</h1>
        <div className="mt-1.5 text-sm text-soft">{t('money.payerIs', { name: p.payer })}</div>
        <Link to="/jogo/$eventId" params={{ eventId: p.gameId }} className="mt-1 inline-flex min-h-8 items-center gap-0.5 text-[13px] font-semibold text-accent hover:text-accent-hover">
          {[t(p.kind === 'game' ? 'teamHome.game' : 'teamHome.training'), time(p.startsAt), p.venue].join(' · ')}
          <IconChevron size={16} />
        </Link>
      </div>
      <MyPart paymentId={p.id} payer={{ name: p.payer, inTeam: true }} amountCents={p.amountCents} status={p.status} />
      <p className="m-0 text-xs leading-relaxed text-muted">{t('money.trackingOnly')}</p>
    </DetailScreen>
  )
}
