import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { backLinkClass, BackIcon, DetailScreen, LoadingScreen, Notice, PageHeader } from '@/components/bits'
import { IconShuffle } from '@/components/icons'
import { useAction, useBalance } from '@/data/queries'
import { shortDate } from '@/lib/format'

const oneDecimal = (n: number) => n.toFixed(1).replace('.', ',')

/** Captain and admin only: two even sides from the captain's scores. */
export function BalancePage({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const [seed, setSeed] = useState(0)
  const balance = useBalance(eventId, seed)
  const confirm = useAction((api, bibs: string[], noBibs: string[]) => api.confirmLineup(eventId, bibs, noBibs))

  const header = (
    <PageHeader
      title={t('balance.title')}
      back={
        <Link to="/jogo/$eventId" params={{ eventId }} aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )

  if (balance.isError) {
    return (
      <DetailScreen header={header}>
        <Notice tone="warn">{t('balance.staffOnly')}</Notice>
      </DetailScreen>
    )
  }
  if (!balance.data) return <LoadingScreen />
  const b = balance.data
  const count = b.bibs.length + b.noBibs.length
  const avg = (total: number, n: number) => (n ? total / n : 0)
  const avgBibs = avg(b.totalBibs, b.bibs.length)
  const avgNoBibs = avg(b.totalNoBibs, b.noBibs.length)

  return (
    <DetailScreen
      header={header}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            disabled={count < 2}
            className="flex h-[50px] items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[15px] font-semibold hover:border-muted disabled:opacity-50"
          >
            <IconShuffle />
            {t('balance.shuffle')}
          </button>
          <button
            type="button"
            disabled={count < 2 || b.confirmed}
            onClick={() => confirm.mutate([b.keys.bibs, b.keys.noBibs])}
            className="h-[50px] rounded-xl bg-accent text-[15px] font-bold text-bg hover:bg-accent-hover disabled:opacity-60"
          >
            {b.confirmed ? t('balance.sent') : t('balance.confirm')}
          </button>
        </div>
      }
    >
      <div className="text-[13px] leading-snug text-muted">
        {shortDate(b.card.startsAt)} · {t('balance.summary', { count })}
        {b.guestCount > 0 && ` ${t('balance.guests', { count: b.guestCount })}`}
      </div>

      {count < 2 ? (
        <Notice tone="warn">{t('balance.tooFew')}</Notice>
      ) : (
        <>
          <section aria-label={t('balance.levelLabel')} className="rounded-[14px] border border-line bg-surface px-3.5 py-3">
            <div className="flex items-baseline justify-between">
              <div className="font-display text-[34px] font-bold leading-none text-accent">{oneDecimal(avgBibs)}</div>
              <div className="text-xs font-semibold text-muted">{t('balance.level', { diff: oneDecimal(Math.abs(avgBibs - avgNoBibs)) })}</div>
              <div className="font-display text-[34px] font-bold leading-none">{oneDecimal(avgNoBibs)}</div>
            </div>
            <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded">
              <div className="bg-accent" style={{ flex: b.totalBibs }} />
              <div className="bg-[#e6eaf0]" style={{ flex: b.totalNoBibs }} />
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            {(['bibs', 'noBibs'] as const).map((side) => (
              <section key={side} className="overflow-hidden rounded-[14px] border border-line bg-surface">
                <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
                  <span className={`h-3.5 w-3.5 rounded-[3px] ${side === 'bibs' ? 'bg-accent' : 'bg-[#e6eaf0]'}`} />
                  <h2 className="m-0 text-sm font-bold">{t(side === 'bibs' ? 'game.bibs' : 'game.noBibs')}</h2>
                </div>
                <ul className="m-0 list-none px-0 py-1">
                  {b[side].map((p) => (
                    <li key={p.key} className="flex items-center gap-1.5 px-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold">{p.isMe ? t('common.you') : p.name}</div>
                        <div className="text-[11px] text-muted">
                          {[p.position && t(`common.positionsShort.${p.position}`), p.isCaptain && t('balance.metaCaptain'), p.isGuest && t('common.guest')].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <span className="flex h-[22px] min-w-[26px] items-center justify-center rounded-[5px] bg-line px-1 text-xs font-bold">{oneDecimal(p.score).replace(',0', '')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <p className="m-0 text-xs leading-relaxed text-muted">{t('balance.note')}</p>
      {b.confirmed && <Notice>{t('balance.confirmed')}</Notice>}
    </DetailScreen>
  )
}
