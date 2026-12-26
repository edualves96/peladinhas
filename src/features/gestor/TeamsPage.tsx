import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { TextInput } from '@/components/ui'
import { findTeams, type ManagedTeam, type ManagerRole, type TeamFilter } from '@/data/managers'
import { planState, type TeamPlanVM } from '@/data/plan'
import { planTitle } from '@/features/plan/PlanCard'
import { planDay, planText } from '@/features/plan/text'
import { dateValue, euros } from '@/lib/format'
import { useManagedTeams } from './hooks'
import { Shell } from './Shell'

/** "Pago até 16 fev". Until the launch, the months a team already has are waiting. */
export function managedTitle(t: TFunction, plan: TeamPlanVM): string {
  const state = planState(plan)
  if (state === 'free') return t('gestor.freeTitle')
  return state === 'off' && plan.packMonths !== null ? t('gestor.waiting', { count: plan.packMonths }) : planTitle(t, plan)
}

const FILTERS: TeamFilter[] = ['all', 'asking', 'trial', 'paid', 'paused', 'free']

export function TeamsPage({ role }: { role: ManagerRole }) {
  const { t } = useTranslation()
  const teams = useManagedTeams()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<TeamFilter>('all')
  const found = findTeams(teams.data ?? [], search, filter)
  return (
    <Shell page="teams" role={role} query={teams}>
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <TextInput type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('gestor.search')} placeholder={t('gestor.search')} className="lg:max-w-xs" />
        <div role="group" aria-label={t('gestor.filter.label')} className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
              className={`h-11 rounded-[10px] border px-3 text-sm font-semibold ${f === filter ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-ink hover:border-muted'}`}
            >
              {t(`gestor.filter.${f}`)}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="m-0 text-xs text-muted">
        {found.length === 0 ? t('gestor.none') : t('gestor.teams', { count: found.length })}
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {found.map((team) => (
          <Row key={team.plan.team.id} team={team} />
        ))}
      </ul>
    </Shell>
  )
}

function Row({ team: { plan, city, createdAt, admin, request } }: { team: ManagedTeam }) {
  const { t } = useTranslation()
  const warn = ['ended', 'paused'].includes(planState(plan))
  return (
    <li>
      <Link
        to="/gestor/equipas/$teamId"
        params={{ teamId: plan.team.id }}
        className="grid gap-x-4 gap-y-1 rounded-xl border border-line bg-surface px-3.5 py-3 hover:border-muted lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center"
      >
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold">{plan.team.name}</span>
          <span className="block truncate text-xs text-muted">{[city, t('gestor.since', { day: planDay(dateValue(createdAt)) })].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="min-w-0 text-[13px]">
          <span className="block truncate">{admin.name}</span>
          <span className="block truncate text-xs text-muted">{admin.email}</span>
        </span>
        <span className="text-[13px] text-soft">{t('gestor.members', { members: plan.members, places: plan.places })}</span>
        <span className="min-w-0 text-[13px] font-semibold">
          <span className={`block ${warn ? 'text-warn' : ''}`}>{managedTitle(t, plan)}</span>
          {request && <span className="block text-accent">{t('gestor.asks', { what: planText(t, request), amount: euros(request.cents) })}</span>}
        </span>
      </Link>
    </li>
  )
}
