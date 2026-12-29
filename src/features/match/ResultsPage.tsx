import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, LoadingScreen, PageHeader, SectionLabel } from '@/components/bits'
import { useTeamData, useTeamResults, useUserKey } from '@/data/queries'
import { PlayedMatch } from './PlayedMatches'

/** Equipa → Resultados: the record, every match against another team, and each player's matches and goals. */
export function ResultsPage() {
  const { t } = useTranslation()
  const userId = useUserKey()[1]
  const team = useTeamData()
  const results = useTeamResults(team.data?.team.id ?? '')
  if (!team.data) return <LoadingScreen query={team} />
  if (!results.data) return <LoadingScreen query={results} />
  const { team: info, role } = team.data
  const { record, matches, players } = results.data
  const box = (label: string, value: string | number) => (
    <div className="min-w-0 rounded-[14px] border border-line bg-surface px-1 py-3 text-center">
      <div className="font-display text-[30px] font-bold leading-none">{value}</div>
      <div className="mt-1 text-xs font-semibold text-muted">{label}</div>
    </div>
  )
  const header = (
    <PageHeader
      title={`${t('result.section')} · ${info.name}`}
      back={
        <Link to="/equipa" aria-label={t('common.back')} className={backLinkClass}>
          <BackIcon />
        </Link>
      }
    />
  )
  if (matches.length === 0) {
    return (
      <DetailScreen header={header}>
        <p className="m-0 py-6 text-center text-sm leading-relaxed text-muted">{t('result.empty')}</p>
      </DetailScreen>
    )
  }
  return (
    <DetailScreen header={header}>
      <div className="grid grid-cols-4 gap-2">
        {box(t('result.won'), record.won)}
        {box(t('result.drawn'), record.drawn)}
        {box(t('result.lost'), record.lost)}
        {box(t('result.goalsFor'), `${record.scored}–${record.conceded}`)}
      </div>

      {players.length > 0 && (
        <section aria-labelledby="jogadores" className="flex flex-col gap-2">
          <SectionLabel id="jogadores" className="mt-1">
            {t('result.players')}
          </SectionLabel>
          <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="py-2 pl-3 text-left font-semibold">
                    {t('result.player')}
                  </th>
                  <th scope="col" className="w-16 py-2 text-center font-semibold">
                    {t('result.matches')}
                  </th>
                  <th scope="col" className="w-16 py-2 pr-2 text-center font-semibold">
                    {t('result.goalsHeader')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <th scope="row" className={`max-w-0 break-words py-2.5 pl-3 text-left text-[15px] font-semibold ${p.id === userId ? 'text-accent' : ''}`}>
                      {p.id === userId ? t('common.you') : p.name}
                    </th>
                    <td className="py-2.5 text-center text-soft">{p.matches}</td>
                    <td className="py-2.5 pr-2 text-center font-display text-xl font-bold leading-none">{p.goals}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="m-0 text-xs leading-snug text-muted">{[t('result.playersNote'), matches.some((m) => m.tournament) && t('result.playersNoteDay')].filter(Boolean).join(' ')}</p>
        </section>
      )}

      <section aria-labelledby="jogos" className="flex flex-col gap-2">
        <SectionLabel id="jogos" className="mt-1">
          {t('result.lastMatches')}
        </SectionLabel>
        {matches.map((m) => (
          <PlayedMatch key={m.id ?? m.gameId} match={m} isStaff={role.isStaff} />
        ))}
      </section>
    </DetailScreen>
  )
}
