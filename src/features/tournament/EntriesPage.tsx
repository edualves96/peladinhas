import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Panel, SectionLabel } from '@/components/bits'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ErrorText, SecondaryButton, TextInput } from '@/components/ui'
import { markPaid, setEntryPrice } from '@/data/liveTournaments'
import { entryTotals, MAX_ENTRY, type MyTournamentVM, type TournamentTeamVM } from '@/data/tournaments'
import { euros, eurosText, parseEuros, shortDate } from '@/lib/format'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { fieldLabel, NeedsOnline, OwnerScreen } from './OwnerScreen'

/** What each team pays the organiser, and who has. Only notes: the money never goes through 5aside. */
export function EntriesPage({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <OwnerScreen id={id} title={t('tournament.entries.title')}>
      {(tournament) => <Entries tournament={tournament} />}
    </OwnerScreen>
  )
}

function Entries({ tournament }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const { teams, paid = {}, entryCents } = tournament
  const totals = entryTotals(tournament)
  // Teams stay where they are when they're marked, so that nobody taps the wrong one.
  const sorted = [...teams].sort((a, b) => Number(a.left) - Number(b.left) || a.name.localeCompare(b.name, 'pt'))
  return (
    <>
      <p className="m-0 text-[13px] leading-snug text-soft">{t('tournament.entries.text')}</p>
      <Price key={entryCents} tournament={tournament} />
      <section aria-labelledby="pagas" className="flex flex-col gap-2">
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
          <SectionLabel id="pagas">{t('tournament.entries.list')}</SectionLabel>
          {totals.teams > 0 && (
            <span className="text-[13px] font-semibold text-soft">
              {[t('tournament.entries.total', { paid: totals.paid, teams: totals.teams }), entryCents && t('tournament.entries.money', { paid: euros(totals.paidCents), all: euros(totals.cents) })].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
        {teams.length === 0 && <p className="m-0 text-sm text-muted">{t('tournament.step.noTeams')}</p>}
        <NeedsOnline />
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {sorted.map((team) => (
            <Entry key={team.id} team={team} paidAt={paid[team.id]} />
          ))}
        </ul>
      </section>
    </>
  )
}

function Price({ tournament: { id, entryCents } }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const before = entryCents ? eurosText(entryCents) : ''
  const [price, setPrice] = useState(before)
  const [bad, setBad] = useState(false)
  const save = useTournamentAction((cents: number) => setEntryPrice(id, cents))

  function submit(event: FormEvent) {
    event.preventDefault()
    const cents = parseEuros(price.trim() || '0')
    const wrong = cents === null || cents > MAX_ENTRY
    setBad(wrong)
    if (!wrong) save.mutate(cents)
  }

  return (
    <Panel aria-label={t('tournament.entries.price')}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <label htmlFor="preco" className={fieldLabel}>
          {t('tournament.entries.price')}
        </label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <TextInput id="preco" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={7} autoComplete="off" aria-describedby="preco-nota" aria-invalid={bad} />
          <SecondaryButton type="submit" disabled={!online || save.isPending || price.trim() === before} className="px-5">
            {t('tournament.save')}
          </SecondaryButton>
        </div>
        <p id="preco-nota" className="m-0 text-xs leading-snug text-muted">
          {t('tournament.entries.priceNote')}
        </p>
        {bad ? <ErrorText>{t('gameForm.errorPrice')}</ErrorText> : <ErrorNotice error={save.error} />}
      </form>
    </Panel>
  )
}

/** One team: ticked once it has paid. */
function Entry({ team, paidAt }: { team: TournamentTeamVM; paidAt: string | undefined }) {
  const { t } = useTranslation()
  const online = useOnline()
  const mark = useTournamentAction((paid: boolean) => markPaid(team.id, paid))
  const checked = mark.isPending ? mark.variables : !!paidAt
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-3 has-[:enabled]:hover:border-muted">
      <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
        <input type="checkbox" checked={checked} disabled={!online || mark.isPending} onChange={(e) => mark.mutate(e.target.checked)} className="h-6 w-6 shrink-0 accent-[#C8F03C]" />
        <span className="min-w-0 flex-1">
          <span className={`block break-words text-[15px] font-semibold leading-snug ${team.left ? 'text-muted line-through' : ''}`}>{team.name}</span>
          <span className={`mt-0.5 block text-xs ${checked ? 'text-accent' : 'text-muted'}`}>
            {[checked ? (paidAt ? t('tournament.entries.paidOn', { day: shortDate(paidAt) }) : t('tournament.entries.paid')) : t('tournament.entries.unpaid'), team.left && t('tournament.left')].filter(Boolean).join(' · ')}
          </span>
        </span>
      </label>
      <ErrorNotice error={mark.error} />
    </li>
  )
}
