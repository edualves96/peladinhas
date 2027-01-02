import { Link, Navigate } from '@tanstack/react-router'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, PageHeader } from '@/components/bits'
import { isHelper, type MyTournamentVM } from '@/data/tournaments'
import { useOnline } from '@/lib/useOnline'
import { useMyTournament } from './hooks'

/** Around one of the organiser's screens: the title, the way back to the tournament, and its data. A helper has only the tournament's own. */
export function OwnerScreen({ id, title, children }: { id: string; title: string | ((tournament: MyTournamentVM) => string); children: (tournament: MyTournamentVM) => ReactNode }) {
  const { t } = useTranslation()
  const query = useMyTournament(id)
  if (!query.data) return <LoadingScreen query={query} gone="tournament" />
  if (isHelper(query.data)) return <Navigate to="/torneios/$id" params={{ id }} replace />
  const back = (
    <Link to="/torneios/$id" params={{ id }} aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  return <DetailScreen header={<PageHeader title={typeof title === 'string' ? title : title(query.data)} back={back} />}>{children(query.data)}</DetailScreen>
}

/** Nothing here works without a connection: there's nothing to send later, and two people may be writing. */
export function NeedsOnline() {
  const { t } = useTranslation()
  return useOnline() ? null : <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>
}

/** A box to tick, with its text. `input` marks it as wrong, and ties it to the error under it (see useField). */
export function Tick({ checked, onChange, input, children }: { checked: boolean; onChange: (checked: boolean) => void; input?: InputHTMLAttributes<HTMLInputElement>; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-base">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} {...input} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
      <span className="min-w-0">{children}</span>
    </label>
  )
}
