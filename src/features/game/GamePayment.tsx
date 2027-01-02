import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowText, Section } from '@/components/bits'
import { answering, type GameVM } from '@/data/games'
import { usePayment } from '@/data/queries'
import { PaymentLink } from '@/features/money/PaymentLink'

/** Once a game has started: what was paid for the pitch, or the way to write it down. */
export function GamePayment({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  // Undefined in a copy saved on this device before payments existed: wait for a fresh one.
  if (game.paymentId === undefined || !['started', 'over'].includes(answering(game))) return null
  return (
    <Section title={t('money.title')}>
      <List>
        {game.paymentId ? (
          <Recorded paymentId={game.paymentId} />
        ) : (
          <Link to="/pagamentos/registar/$eventId" params={{ eventId: game.id }} className={rowClass}>
            <RowText title={t(game.tournament ? 'tournament.day.record' : 'money.recordGame')} />
            <RowArrow />
          </Link>
        )}
      </List>
    </Section>
  )
}

function Recorded({ paymentId }: { paymentId: string }) {
  const { data } = usePayment(paymentId)
  return data ? <PaymentLink payment={data.payment} /> : null
}
