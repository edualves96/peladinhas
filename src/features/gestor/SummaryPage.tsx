import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { List, RowArrow, rowClass, RowText, Section, Todo } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import type { ManagedTeam, ManagedTournament, ManagerRole, Metric, Stats } from '@/data/managers'
import { planDay, planText } from '@/features/plan/text'
import { euros, relativeDay } from '@/lib/format'
import { useManagedTeams, useManagedTournaments, useStats } from './hooks'
import { OffNotice, Shell } from './Shell'
import { BLUE, count, Figure, LIME, RED, type Series, WeekChart, Weeks } from './WeekChart'

/** Alerts are deleted after 60 days, so older weeks would look empty when they weren't. */
const ALERT_WEEKS = 8

export function SummaryPage({ role }: { role: ManagerRole }) {
  const stats = useStats()
  const teams = useManagedTeams()
  const tournaments = useManagedTournaments()
  return (
    <Shell page="home" role={role} query={stats}>
      {stats.data && !stats.data.launched && <OffNotice launchDay={stats.data.launchDay} />}
      {teams.data && <Requests teams={teams.data.filter((team) => team.request)} />}
      {tournaments.data && <TournamentRequests tournaments={tournaments.data.filter((x) => x.request)} />}
      {stats.data && <Numbers stats={stats.data} />}
    </Shell>
  )
}

/** Teams waiting for someone to answer. Nothing before anyone can ask. */
function Requests({ teams }: { teams: ManagedTeam[] }) {
  const { t } = useTranslation()
  if (teams.length === 0) return null
  return (
    <Section title={t('gestor.requests')}>
      <List as="ul">
        {teams.map(({ plan, admin, request }) => (
          <li key={plan.team.id}>
            <Link to="/gestor/equipas/$teamId" params={{ teamId: plan.team.id }} className={rowClass}>
              <RowText title={plan.team.name}>
                <Todo>{t('gestor.asks', { what: planText(t, request!), amount: euros(request!.cents) })}</Todo>
                <span className="block">{t('gestor.askedOn', { name: admin.name, when: relativeDay(request!.askedAt) })}</span>
              </RowText>
              <RowArrow />
            </Link>
          </li>
        ))}
      </List>
    </Section>
  )
}

/** Tournaments waiting to be published, or for more places. */
function TournamentRequests({ tournaments }: { tournaments: ManagedTournament[] }) {
  const { t } = useTranslation()
  if (tournaments.length === 0) return null
  return (
    <Section title={t('gestor.tournament.requests')}>
      <List as="ul">
        {tournaments.map(({ id, name, organiser, request }) => (
          <li key={id}>
            <Link to="/gestor/torneios/$id" params={{ id }} className={rowClass}>
              <RowText title={name}>
                <Todo>{t('gestor.asks', { what: t('gestor.upTo', { count: request!.places }), amount: euros(request!.cents) })}</Todo>
                <span className="block">{t('gestor.askedOn', { name: organiser, when: relativeDay(request!.createdAt) })}</span>
              </RowText>
              <RowArrow />
            </Link>
          </li>
        ))}
      </List>
    </Section>
  )
}

/** The four that say how 5aside is doing, and then all the others, a row each that opens its chart. */
function Numbers({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  const of = (metric: Metric) => stats.totals[metric] ?? { total: 0, week: 0, month: 0 }
  const values = (metric: Metric, weeks = stats.weeks) => weeks.map((w) => w.counts[metric] ?? 0)
  const recent = (metric: Metric) => t('gestor.recent', { week: count(of(metric).week), month: count(of(metric).month) })
  const row = (metric: Metric, weeks = stats.weeks, color = LIME) => (
    <Row title={t(`gestor.metric.${metric as 'teams'}`)} value={count(of(metric).total)} caption={recent(metric)} weeks={weeks} series={[{ label: '', color, values: values(metric, weeks) }]} />
  )
  const lately = stats.weeks.slice(-ALERT_WEEKS)
  const money = of('by_hand').total + of('stripe').total
  const refunded = of('refunded').total
  const tournamentRefunded = of('tournament_refunded').total
  return (
    <>
      {stats.launched && (
        <Section title={t('gestor.plans')}>
          <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
            {(['trial', 'paid', 'free', 'paused'] as const).map((state) => (
              <div key={state} className="flex flex-col-reverse justify-end bg-surface px-4 py-3">
                <dt className="text-sm text-muted">{t(`gestor.plan.${state}`)}</dt>
                <dd className={`m-0 font-display text-xl font-bold ${state === 'paused' && stats.plans.paused > 0 ? 'text-warn' : ''}`}>{stats.plans[state]}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
      <Section title={t('gestor.groups.use')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Figure title={t('gestor.activeTeams')} value={count(stats.activeTeams)} caption={t('gestor.activeTeamsText')} />
          <Figure title={t('gestor.activePeople')} value={count(stats.activePeople.week)} caption={t('gestor.activePeopleText', { month: stats.activePeople.month })} />
          <WeekChart title={t('gestor.metric.games')} value={count(of('games').total)} caption={recent('games')} weeks={stats.weeks} series={[{ label: '', color: LIME, values: values('games') }]} />
          <WeekChart
            title={t('gestor.metric.money')}
            value={euros(money)}
            caption={[t('gestor.moneyText', { hand: euros(of('by_hand').total), stripe: euros(of('stripe').total) }), refunded > 0 && t('gestor.moneyBack', { amount: euros(refunded) })].filter(Boolean).join('. ')}
            weeks={stats.weeks}
            series={[
              { label: t('gestor.metric.by_hand'), color: LIME, values: values('by_hand') },
              { label: t('gestor.metric.stripe'), color: BLUE, values: values('stripe') },
            ]}
            format={euros}
          />
        </div>
      </Section>
      <Section title={t('gestor.groups.rest')}>
        <List>
          {row('teams')}
          {row('people')}
          {row('answers')}
          {row('polls')}
          {row('pitches')}
          {row('invites')}
          {row('tournaments')}
          {row('published')}
          {row('finished')}
          <Row
            title={t('gestor.metric.tournament_money')}
            value={euros(of('tournament_money').total)}
            caption={tournamentRefunded > 0 ? t('gestor.moneyBack', { amount: euros(tournamentRefunded) }) : t('gestor.tournament.moneyText')}
            weeks={stats.weeks}
            series={[{ label: '', color: LIME, values: values('tournament_money') }]}
            format={euros}
          />
          {row('sent', lately)}
          {row('failed', lately, RED)}
          <Row title={t('gestor.phones')} value={count(stats.phones.devices)} caption={`${t('gestor.phonesText', { count: stats.phones.people })}. ${t('gestor.alertsKept')}`} />
        </List>
        <Table stats={stats} />
      </Section>
    </>
  )
}

/** One number. It opens to show its weeks. Without any, what there is to say about it is always there. */
function Row({ title, value, caption, weeks, series, format }: { title: string; value: string; caption: string; weeks?: Stats['weeks']; series?: Series[]; format?: (n: number) => string }) {
  const [open, setOpen] = useState(false)
  const number = <span className="shrink-0 font-display text-lg font-bold tabular-nums">{value}</span>
  if (!weeks || !series)
    return (
      <div className="flex min-h-14 items-center gap-3 py-2 pl-3.5 pr-11">
        <RowText title={title}>{caption}</RowText>
        {number}
      </div>
    )
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="group">
      <summary className={`${rowClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <RowText title={title}>{!open && caption}</RowText>
        {number}
        <IconChevron className="shrink-0 text-muted transition-transform group-open:rotate-90" />
      </summary>
      {open && (
        <div className="flex h-44 flex-col px-3.5 pb-4">
          <Weeks title={title} caption={caption} weeks={weeks} series={series} format={format} />
        </div>
      )}
    </details>
  )
}

const COLUMNS: Metric[] = ['teams', 'people', 'games', 'answers', 'polls', 'pitches', 'invites', 'tournaments', 'published', 'finished', 'sent', 'failed', 'by_hand', 'stripe', 'refunded', 'tournament_money', 'tournament_refunded']
const MONEY: Metric[] = ['by_hand', 'stripe', 'refunded', 'tournament_money', 'tournament_refunded']

/** Every number in the charts, for whoever can't see or point at them. */
function Table({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  const cell = 'border-t border-line px-2.5 py-2 text-right tabular-nums'
  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="min-h-11 cursor-pointer px-3.5 py-3 text-sm font-semibold">{t('gestor.table')}</summary>
      <div className="overflow-x-auto pb-2">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="align-bottom text-muted">
              <th scope="col" className="sticky left-0 bg-surface px-3.5 py-2 text-left font-semibold">
                {t('gestor.week')}
              </th>
              {COLUMNS.map((metric) => (
                <th key={metric} scope="col" className="px-2.5 py-2 text-right font-semibold">
                  {t(`gestor.metric.${metric as 'teams'}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.weeks.toReversed().map(({ week, counts }, i) => (
              <tr key={week}>
                <th scope="row" className="sticky left-0 whitespace-nowrap border-t border-line bg-surface px-3.5 py-2 text-left font-semibold">
                  {planDay(week)}
                </th>
                {COLUMNS.map((metric) => (
                  <td key={metric} className={cell}>
                    {(metric === 'sent' || metric === 'failed') && i >= ALERT_WEEKS ? '–' : MONEY.includes(metric) ? euros(counts[metric] ?? 0) : count(counts[metric] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
