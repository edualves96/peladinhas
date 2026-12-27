import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import { currentChallenges } from '@/data/matches'
import { useMyChallenges } from '@/data/queries'
import { dayOfMonth, time, weekdayShort } from '@/lib/format'

/** On Início: other teams that challenged one I run. Nothing when there are none. */
export function MyChallenges() {
  const { t } = useTranslation()
  const challenges = currentChallenges(useMyChallenges().data ?? [])
  if (challenges.length === 0) return null
  return (
    <section aria-labelledby="desafios" className="flex flex-col gap-2">
      <SectionLabel id="desafios" className="mt-1">
        {t('challenge.section')}
      </SectionLabel>
      {challenges.map((c) => (
        <Link key={c.code} to="/desafio/$code" params={{ code: c.code }} className="flex items-center gap-3 rounded-xl border border-accent bg-surface px-3 py-2.5 hover:border-accent-hover">
          <div className="w-10 shrink-0 text-center">
            <div className="text-[11px] font-semibold text-muted">{weekdayShort(c.startsAt)}</div>
            <div className="font-display text-2xl font-bold leading-none">{dayOfMonth(c.startsAt)}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="break-words text-[15px] font-semibold">{t('match.against', { opponent: c.opponent })}</div>
            <div className="mt-0.5 truncate text-xs text-muted">{t('challenge.line', { time: time(c.startsAt), venue: c.venue, team: c.team })}</div>
          </div>
          <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-bg">{t('challenge.answer')}</span>
          <IconChevron className="shrink-0 text-muted" />
        </Link>
      ))}
    </section>
  )
}
