import type { TFunction } from 'i18next'
import type { PaymentVM } from '@/data/money'
import { planText } from '@/features/plan/text'

/** "Campo de qui 24 dez", or "Plano da equipa: 3 meses". */
export const paymentTitle = (t: TFunction, { game, plan }: PaymentVM, date: (d: string) => string) =>
  game ? t('money.pitch', { when: date(game.startsAt).toLowerCase() }) : t('money.plan', { what: planText(t, plan ?? { months: 0, packs: 0 }) })
