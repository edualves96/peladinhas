import { Link, Navigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, PageHeader } from '@/components/bits'
import { isHelper, type MyTournamentVM } from '@/data/tournaments'
import { useOnline } from '@/lib/useOnline'
import { useMyTournament } from './hooks'

/** Around one of the organiser's screens: the title, the way back to the tournament, and its data. A helper has only the tournament's own. */
export function OwnerScreen({ id, title, children }: { id: string; title: string; children: (tournament: MyTournamentVM) => ReactNode }) {
  const { t } = useTranslation()
  const query = useMyTournament(id)
  if (!query.data) return <LoadingScreen query={query} />
  if (isHelper(query.data)) return <Navigate to="/torneios/$id" params={{ id }} replace />
  const back = (
    <Link to="/torneios/$id" params={{ id }} aria-label={t('common.back')} className={backLinkClass}>
      <BackIcon />
    </Link>
  )
  return <DetailScreen header={<PageHeader title={title} back={back} />}>{children(query.data)}</DetailScreen>
}

export const fieldLabel = 'flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-soft'

/** Nothing here works without a connection: there's nothing to send later, and two people may be writing. */
export function NeedsOnline() {
  const { t } = useTranslation()
  return useOnline() ? null : <p className="m-0 text-sm text-warn-ink">{t('offline.needed')}</p>
}

/** A box to tick, with its text. */
export function Tick({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1 text-sm leading-snug">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-px h-5 w-5 shrink-0 accent-[#C8F03C]" />
      <span>{children}</span>
    </label>
  )
}
