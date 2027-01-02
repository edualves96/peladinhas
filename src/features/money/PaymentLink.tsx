import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { RowArrow, rowClass, RowText, Todo } from '@/components/bits'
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
  const todo = [
    mine?.status === 'owed' && t('money.youOwe', { amount: euros(mine.amountCents) }),
    mine?.status === 'claimed_paid' && t(waiting ? 'money.unsent' : 'money.status.claimed_paid'),
    payer.isMe && claimed > 0 && t('money.toConfirm', { count: claimed }),
  ].filter(Boolean)
  return (
    <Link to="/pagamentos/$paymentId" params={{ paymentId: payment.id }} className={rowClass}>
      <RowText title={paymentTitle(t, payment, shortDate)} className={settled ? 'text-soft' : ''}>
        {todo.length > 0 && (
          <>
            <Todo>{todo.join(' · ')}</Todo> ·{' '}
          </>
        )}
        {payer.isMe ? t('money.youPaid', { total }) : t('money.theyPaid', { name: payer.name, total })} · {settled ? t('money.allPaid') : t('money.paidOf', { paid, count: people })}
      </RowText>
      <RowArrow />
    </Link>
  )
}
