import { useTranslation } from 'react-i18next'
import { ErrorNotice } from '@/components/ErrorNotice'
import { listTournament } from '@/data/liveTournaments'
import type { MyTournamentVM } from '@/data/tournaments'
import { useOnline } from '@/lib/useOnline'
import { useTournamentAction } from './hooks'
import { NeedsOnline, Tick } from './OwnerScreen'

/** Whether everyone finds this one in Torneios. Without it, only whoever has the link. It can change at any time. */
export function ListedTick({ tournament: { id, listed } }: { tournament: MyTournamentVM }) {
  const { t } = useTranslation()
  const online = useOnline()
  const save = useTournamentAction((on: boolean) => listTournament(id, on))
  // What was just tapped, until the answer is back.
  const checked = save.isPending ? save.variables : !!listed
  return (
    <div className="border-t border-line pt-2.5">
      <Tick checked={checked} onChange={(on) => online && !save.isPending && save.mutate(on)}>
        <span className="font-semibold">{t('tournament.list.show')}</span>
        <span className="mt-0.5 block text-[13px] text-muted">{t('tournament.list.showText')}</span>
      </Tick>
      <ErrorNotice error={save.error} />
      <NeedsOnline />
    </div>
  )
}
