import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron, IconPlus, IconWallet } from '@/components/icons'
import { useHome } from '@/data/queries'
import { euros, relativeDay } from '@/lib/format'

/** Demo only, until their milestones land: open polls (M4) and the pitch money (M5). */
export function DemoHomeExtras() {
  const { t } = useTranslation()
  const { data } = useHome()
  if (!data?.team) return null
  return (
    <>
      <section aria-labelledby="so" className="flex flex-col gap-2">
        <div className="mt-1 flex items-center justify-between">
          <SectionLabel id="so">{t('teamHome.polls')}</SectionLabel>
          {data.role.isStaff && (
            <Link to="/sondagens/nova" className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
              <IconPlus size={16} />
              {t('teamHome.newPoll')}
            </Link>
          )}
        </div>
        {data.polls.length === 0 && <p className="text-sm text-muted">{t('teamHome.noPolls')}</p>}
        {data.polls.map((p) => (
          <Link
            key={p.id}
            to="/sondagem/$pollId"
            params={{ pollId: p.id }}
            className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{p.question}</div>
              <div className="mt-0.5 text-xs text-muted">
                {t('teamHome.pollMeta', { author: p.author, count: p.votes, when: relativeDay(p.closesAt) })}
                {p.iVoted && ` · ${t('teamHome.voted')}`}
              </div>
            </div>
            {p.iVoted ? (
              <IconChevron className="text-muted" />
            ) : (
              <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('teamHome.vote')}</span>
            )}
          </Link>
        ))}
      </section>

      <Link to="/pagamentos" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted">
        <IconWallet className="text-muted" />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{t('nav.money')}</div>
          <div className="mt-0.5 text-xs text-muted">
            {data.money.kind === 'admin'
              ? [
                  data.money.latestLabel && `${data.money.latestLabel}: ${data.money.owed ? t('teamHome.owedCount', { count: data.money.owed }) : t('teamHome.allPaid')}`,
                  data.money.planActive ? t('teamHome.planActive') : t('teamHome.trial', { count: data.money.trialDaysLeft }),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : data.money.owedCents > 0
                ? t('teamHome.youOwe', { amount: euros(data.money.owedCents) })
                : t('teamHome.nothingOwed')}
          </div>
        </div>
        <IconChevron className="text-muted" />
      </Link>
    </>
  )
}
