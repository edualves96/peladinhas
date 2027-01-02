import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, List, LoadingScreen, PageHeader, plainRowClass, RowArrow, rowClass } from '@/components/bits'
import { useAlerts, useReadAlerts } from '@/data/queries'
import type { AlertVM } from '@/data/notifications'
import { relativeDay, time } from '@/lib/format'
import { PushSettings } from './PushSettings'

/** The bell: what happened, newest first. Opening it marks everything as read. */
export function NotificationsPage() {
  const { t } = useTranslation()
  const alerts = useAlerts()
  // They stop being unread the moment the screen opens. This remembers which ones were new, for the dots.
  const [fresh, setFresh] = useState<readonly string[]>([])
  const arrived = alerts.data?.filter((a) => a.unread && !fresh.includes(a.id)) ?? []
  if (arrived.length > 0) setFresh([...fresh, ...arrived.map((a) => a.id)])
  useReadAlerts('all')

  if (!alerts.data) return <LoadingScreen query={alerts} />
  const header = (
    <PageHeader
      title={t('nav.alerts')}
      back={
        <Link to="/" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  return (
    <DetailScreen header={header}>
      <PushSettings hideWhenOn />
      {alerts.data.length === 0 ? (
        <p className="m-0 py-6 text-center text-base text-muted">{t('alerts.empty')}</p>
      ) : (
        <List as="ul">
          {alerts.data.map((alert) => (
            <li key={alert.id}>
              <Alert alert={alert} isNew={fresh.includes(alert.id)} />
            </li>
          ))}
        </List>
      )}
    </DetailScreen>
  )
}

function Alert({ alert, isNew }: { alert: AlertVM; isNew: boolean }) {
  const { t } = useTranslation()
  const content = (
    <span className="min-w-0 flex-1">
      <span className="block break-words text-base font-semibold leading-snug">
        {isNew && (
          <>
            <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
            <span className="sr-only">{t('alerts.new')} </span>
          </>
        )}
        {alert.title}
      </span>
      <span className="mt-0.5 block break-words text-sm text-soft">{alert.body}</span>
      <span className="mt-0.5 block text-sm text-muted">
        {relativeDay(alert.createdAt)}, {time(alert.createdAt)}
      </span>
    </span>
  )
  const link = {
    className: rowClass,
    children: (
      <>
        {content}
        <RowArrow />
      </>
    ),
  }
  if (alert.eventId) return <Link to="/jogo/$eventId" params={{ eventId: alert.eventId }} {...link} />
  if (alert.pollId) return <Link to="/sondagem/$pollId" params={{ pollId: alert.pollId }} {...link} />
  if (alert.expenseId) return <Link to="/pagamentos/$paymentId" params={{ paymentId: alert.expenseId }} {...link} />
  if (alert.challenge) return <Link to="/desafio/$code" params={{ code: alert.challenge }} {...link} />
  // A Gestor isn't in the team, so theirs opens in the dashboard.
  if (alert.planTeamId && alert.type === 'plan_requested') return <Link to="/gestor/equipas/$teamId" params={{ teamId: alert.planTeamId }} {...link} />
  if (alert.planTeamId) return <Link to="/plano/$teamId" params={{ teamId: alert.planTeamId }} {...link} />
  if (alert.tournament && alert.type === 'tournament_requested') return <Link to="/gestor/torneios/$id" params={{ id: alert.tournament }} {...link} />
  // A captain's opens the page everyone sees. The organiser's and a helper's, where they write.
  if (alert.page) return <Link to="/torneio/$code" params={{ code: alert.page }} {...link} />
  if (alert.tournament) return <Link to="/torneios/$id" params={{ id: alert.tournament }} {...link} />
  return <div className={plainRowClass}>{content}</div>
}
