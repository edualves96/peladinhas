import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { IconChevron } from '@/components/icons'
import { myDebt, paymentTally, type PaymentVM } from '@/data/money'
import { useClaim } from '@/data/queries'
import { euros, shortDate } from '@/lib/format'
import { paymentTitle } from './paymentTitle'

/** One payment in a list: which game, who paid, how many have paid them back, and what's left for me to do. */
export function PaymentLink({ payment }: { payment: PaymentVM }) {
  const { t } = useTranslation()
  const { waiting } = useClaim(payment.id)
  const { people, paid, claimed, settled } = paymentTally(payment)
  const mine = myDebt(payment)
  const { payer } = payment
  const total = euros(payment.totalCents)
  return (
    <Link to="/pagamentos/$paymentId" params={{ paymentId: payment.id }} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
      <div className="min-w-0 flex-1">
        <div className={`text-[15px] font-semibold ${settled ? 'text-soft' : ''}`}>{paymentTitle(t, payment, shortDate)}</div>
        <div className="mt-0.5 break-words text-xs text-muted">
          {payer.isMe ? t('money.youPaid', { total }) : t('money.theyPaid', { name: payer.name, total })} · {settled ? t('money.allPaid') : t('money.paidOf', { paid, count: people })}
        </div>
      </div>
      {mine && mine.status === 'owed' && <span className="shrink-0 rounded-full bg-warn px-2.5 py-1 text-xs font-bold text-bg">{t('money.youOwe', { amount: euros(mine.amountCents) })}</span>}
      {mine?.status === 'claimed_paid' && <span className="shrink-0 text-xs font-semibold text-warn">{t(waiting ? 'money.unsent' : 'money.status.claimed_paid')}</span>}
      {payer.isMe && claimed > 0 && <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('money.toConfirm', { count: claimed })}</span>}
      <IconChevron className="shrink-0 text-muted" />
    </Link>
  )
}
