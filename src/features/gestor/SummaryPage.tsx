import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconChevron } from '@/components/icons'
import type { ManagedTeam, ManagedTournament, ManagerRole, Metric, Stats } from '@/data/managers'
import { planDay, planText } from '@/features/plan/text'
import { euros, relativeDay } from '@/lib/format'
import { useManagedTeams, useManagedTournaments, useStats } from './hooks'
import { OffNotice, Shell } from './Shell'
import { BLUE, count, Figure, LIME, WeekChart } from './WeekChart'

const DANGER = '#d0584a'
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
    <section aria-labelledby="pedidos" className="flex flex-col gap-2">
      <SectionLabel id="pedidos">{t('gestor.requests')}</SectionLabel>
      <ul className="m-0 grid list-none gap-2 p-0 lg:grid-cols-2">
        {teams.map(({ plan, admin, request }) => (
          <li key={plan.team.id}>
            <Link to="/gestor/equipas/$teamId" params={{ teamId: plan.team.id }} className="flex h-full items-center gap-3 rounded-xl border border-accent bg-surface p-3 hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">{plan.team.name}</span>
                <span className="mt-0.5 block text-sm">{t('gestor.asks', { what: planText(t, request!), amount: euros(request!.cents) })}</span>
                <span className="mt-0.5 block text-xs text-muted">{t('gestor.askedOn', { name: admin.name, when: relativeDay(request!.askedAt) })}</span>
              </span>
              <IconChevron className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Tournaments waiting to be published, or for more places. */
function TournamentRequests({ tournaments }: { tournaments: ManagedTournament[] }) {
  const { t } = useTranslation()
  if (tournaments.length === 0) return null
  return (
    <section aria-labelledby="torneios-pedidos" className="flex flex-col gap-2">
      <SectionLabel id="torneios-pedidos">{t('gestor.tournament.requests')}</SectionLabel>
      <ul className="m-0 grid list-none gap-2 p-0 lg:grid-cols-2">
        {tournaments.map(({ id, name, organiser, request }) => (
          <li key={id}>
            <Link to="/gestor/torneios/$id" params={{ id }} className="flex h-full items-center gap-3 rounded-xl border border-accent bg-surface p-3 hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">{name}</span>
                <span className="mt-0.5 block text-sm">{t('gestor.asks', { what: t('tournament.upTo', { count: request!.places }), amount: euros(request!.cents) })}</span>
                <span className="mt-0.5 block text-xs text-muted">{t('gestor.askedOn', { name: organiser, when: relativeDay(request!.createdAt) })}</span>
              </span>
              <IconChevron className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionLabel>{title}</SectionLabel>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  )
}

function Numbers({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  const of = (metric: Metric) => stats.totals[metric] ?? { total: 0, week: 0, month: 0 }
  const values = (metric: Metric, weeks = stats.weeks) => weeks.map((w) => w.counts[metric] ?? 0)
  const recent = (metric: Metric) => t('gestor.recent', { week: count(of(metric).week), month: count(of(metric).month) })
  const chart = (metric: Metric, className?: string) => (
    <WeekChart title={t(`gestor.metric.${metric as 'teams'}`)} value={count(of(metric).total)} caption={recent(metric)} weeks={stats.weeks} series={[{ label: '', color: LIME, values: values(metric) }]} className={className} />
  )
  const lately = stats.weeks.slice(-ALERT_WEEKS)
  const alerts = (metric: 'sent' | 'failed', color: string) => (
    <WeekChart title={t(`gestor.metric.${metric}`)} value={count(of(metric).total)} caption={recent(metric)} weeks={lately} series={[{ label: '', color, values: values(metric, lately) }]} />
  )
  const money = of('by_hand').total + of('stripe').total
  return (
    <>
      {stats.launched && (
        <section className="flex flex-col gap-2">
          <SectionLabel>{t('gestor.plans')}</SectionLabel>
          <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-4">
            {(['trial', 'paid', 'free', 'paused'] as const).map((state) => (
              <div key={state} className="flex flex-col-reverse justify-end bg-surface p-3.5">
                <dt className="mt-1 text-xs text-muted">{t(`gestor.plan.${state}`)}</dt>
                <dd className={`m-0 font-display text-[34px] font-bold leading-none ${state === 'paused' && stats.plans.paused > 0 ? 'text-warn' : ''}`}>{stats.plans[state]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <Group title={t('gestor.groups.teams')}>
        {chart('teams')}
        {chart('people')}
        <div className="grid gap-3 max-lg:sm:col-span-2 max-lg:sm:grid-cols-2">
          <Figure title={t('gestor.activeTeams')} value={count(stats.activeTeams)} caption={t('gestor.activeTeamsText')} />
          <Figure title={t('gestor.activePeople')} value={count(stats.activePeople.week)} caption={t('gestor.activePeopleText', { month: stats.activePeople.month })} />
        </div>
      </Group>
      <Group title={t('gestor.groups.use')}>
        {chart('games', 'sm:col-span-2')}
        {chart('answers')}
        {chart('polls')}
        {chart('pitches')}
        {chart('invites')}
      </Group>
      <Group title={t('gestor.groups.tournaments')}>
        {chart('tournaments')}
        {chart('published')}
        {chart('finished')}
      </Group>
      <Group title={t('gestor.groups.alerts')}>
        {alerts('sent', LIME)}
        {alerts('failed', DANGER)}
        <Figure title={t('gestor.phones')} value={count(stats.phones.devices)} caption={`${t('gestor.phonesText', { count: stats.phones.people })}. ${t('gestor.alertsKept')}`} />
      </Group>
      <Group title={t('gestor.groups.money')}>
        <WeekChart
          title={t('gestor.metric.money')}
          value={euros(money)}
          caption={[t('gestor.moneyText', { hand: euros(of('by_hand').total), stripe: euros(of('stripe').total) }), of('refunded').total > 0 && t('gestor.moneyBack', { amount: euros(of('refunded').total) })].filter(Boolean).join('. ')}
          weeks={stats.weeks}
          series={[
            { label: t('gestor.metric.by_hand'), color: LIME, values: values('by_hand') },
            { label: t('gestor.metric.stripe'), color: BLUE, values: values('stripe') },
          ]}
          format={euros}
          className="sm:col-span-2 lg:col-span-3"
        />
        <WeekChart
          title={t('gestor.metric.tournament_money')}
          value={euros(of('tournament_money').total)}
          caption={of('tournament_refunded').total > 0 ? t('gestor.moneyBack', { amount: euros(of('tournament_refunded').total) }) : t('gestor.tournament.moneyText')}
          weeks={stats.weeks}
          series={[{ label: '', color: LIME, values: values('tournament_money') }]}
          format={euros}
          className="sm:col-span-2 lg:col-span-3"
        />
      </Group>
      <Table stats={stats} />
    </>
  )
}

const COLUMNS: Metric[] = ['teams', 'people', 'games', 'answers', 'polls', 'pitches', 'invites', 'tournaments', 'published', 'finished', 'sent', 'failed', 'by_hand', 'stripe', 'refunded', 'tournament_money', 'tournament_refunded']
const MONEY: Metric[] = ['by_hand', 'stripe', 'refunded', 'tournament_money', 'tournament_refunded']

/** Every number in the charts, for whoever can't see or point at them. */
function Table({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  const cell = 'border-t border-line px-2.5 py-2 text-right tabular-nums'
  return (
    <details className="rounded-[14px] border border-line bg-surface">
      <summary className="cursor-pointer px-3.5 py-3 text-sm font-semibold">{t('gestor.table')}</summary>
      <div className="overflow-x-auto pb-2">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="align-bottom text-xs text-muted">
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
