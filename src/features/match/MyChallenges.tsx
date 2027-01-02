import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowDay, RowText, Section, Todo } from '@/components/bits'
import { currentChallenges } from '@/data/matches'
import { useMyChallenges } from '@/data/queries'
import { dayOfMonth, time, weekdayShort } from '@/lib/format'

/** On Início: other teams that challenged one I run. Nothing when there are none. */
export function MyChallenges() {
  const { t } = useTranslation()
  const challenges = currentChallenges(useMyChallenges().data ?? [])
  if (challenges.length === 0) return null
  return (
    <Section title={t('challenge.section')}>
      <List>
        {challenges.map((c) => (
          <Link key={c.code} to="/desafio/$code" params={{ code: c.code }} className={rowClass}>
            <RowDay top={weekdayShort(c.startsAt)} day={dayOfMonth(c.startsAt)} />
            <RowText title={t('match.against', { opponent: c.opponent })}>
              <Todo>{t('challenge.answer')}</Todo> · {t('challenge.line', { time: time(c.startsAt), venue: c.venue, team: c.team })}
            </RowText>
            <RowArrow />
          </Link>
        ))}
      </List>
    </Section>
  )
}
