import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconEuro } from '@/components/icons'
import { answering, type GameVM } from '@/data/games'
import { usePayment } from '@/data/queries'
import { PaymentLink } from '@/features/money/PaymentLink'

/** Once a game has started: what was paid for the pitch, or the way to write it down. */
export function GamePayment({ game }: { game: GameVM }) {
  const { t } = useTranslation()
  // Undefined in a copy saved on this device before payments existed: wait for a fresh one.
  if (game.paymentId === undefined || !['started', 'over'].includes(answering(game))) return null
  return (
    <section aria-labelledby="campo" className="flex flex-col gap-2">
      <SectionLabel id="campo">{t('money.title')}</SectionLabel>
      {game.paymentId ? (
        <Recorded paymentId={game.paymentId} />
      ) : (
        <Link
          to="/pagamentos/registar/$eventId"
          params={{ eventId: game.id }}
          className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-[15px] font-semibold hover:border-muted"
        >
          <IconEuro />
          {t(game.tournament ? 'tournament.day.record' : 'money.recordGame')}
        </Link>
      )}
    </section>
  )
}

function Recorded({ paymentId }: { paymentId: string }) {
  const { data } = usePayment(paymentId)
  return data ? <PaymentLink payment={data.payment} /> : null
}
