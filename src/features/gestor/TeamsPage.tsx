import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { List, rowClass, Todo } from '@/components/bits'
import { optionClass, TextInput } from '@/components/ui'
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
      <div className="flex flex-col gap-3">
        <TextInput type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('gestor.search')} placeholder={t('gestor.search')} className="lg:max-w-sm" />
        <div role="group" aria-label={t('gestor.filter.label')} className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
              className={`min-h-11 rounded-xl px-3 text-sm ${optionClass(f === filter)}`}
            >
              {t(`gestor.filter.${f}`)}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="m-0 text-sm text-muted">
        {found.length === 0 ? t('gestor.none') : t('gestor.teams', { count: found.length })}
      </p>
      {found.length > 0 && (
        <List as="ul">
          {found.map((team) => (
            <Row key={team.plan.team.id} team={team} />
          ))}
        </List>
      )}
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
        className={`${rowClass} grid! gap-x-4! gap-y-1! py-3! lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)]`}
      >
        <span className="min-w-0">
          <span className="block break-words text-base font-semibold">{plan.team.name}</span>
          <span className="block break-words text-sm text-muted">{[city, t('gestor.since', { day: planDay(dateValue(createdAt)) })].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="min-w-0 text-sm">
          <span className="block break-words">{admin.name}</span>
          <span className="block break-words text-sm text-muted">{admin.email}</span>
        </span>
        <span className="text-sm text-muted">{t('gestor.members', { members: plan.members, places: plan.places })}</span>
        <span className="min-w-0 text-sm font-semibold">
          <span className={`block ${warn ? 'text-warn' : ''}`}>{managedTitle(t, plan)}</span>
          {request && (
            <span className="block">
              <Todo>{t('gestor.asks', { what: planText(t, request), amount: euros(request.cents) })}</Todo>
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}
