import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { BackIcon, backLinkClass, DetailScreen, List, LoadingScreen, PageHeader, Section } from '@/components/bits'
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
  const { role } = team.data
  const { record, matches, players } = results.data
  const header = (
    <PageHeader
      title={t('result.section')}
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
        <p className="m-0 py-6 text-center text-base text-muted">{t('result.empty')}</p>
      </DetailScreen>
    )
  }
  return (
    <DetailScreen header={header}>
      <dl className="m-0 grid grid-cols-4 divide-x divide-line rounded-xl border border-line bg-surface py-3 text-center">
        {(
          [
            ['result.won', record.won],
            ['result.drawn', record.drawn],
            ['result.lost', record.lost],
            ['result.goalsFor', `${record.scored}–${record.conceded}`],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse px-1">
            <dt className="text-sm text-muted">{t(label)}</dt>
            <dd className="m-0 font-display text-xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      {players.length > 0 && (
        <Section title={t('result.players')}>
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-sm text-muted">
                  <th scope="col" className="py-2 pl-3.5 text-left font-normal">
                    {t('result.player')}
                  </th>
                  <th scope="col" className="w-16 py-2 text-center font-normal">
                    {t('result.matches')}
                  </th>
                  <th scope="col" className="w-16 py-2 pr-2 text-center font-normal">
                    {t('result.goalsHeader')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <th scope="row" className={`max-w-0 break-words py-2.5 pl-3.5 text-left text-base ${p.id === userId ? 'font-semibold' : 'font-normal'}`}>
                      {p.id === userId ? t('common.you') : p.name}
                    </th>
                    <td className="py-2.5 text-center text-soft">{p.matches}</td>
                    <td className="py-2.5 pr-2 text-center font-display text-lg font-bold leading-none">{p.goals}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="m-0 text-sm text-muted">{[t('result.playersNote'), matches.some((m) => m.tournament) && t('result.playersNoteDay')].filter(Boolean).join(' ')}</p>
        </Section>
      )}

      <Section title={t('result.lastMatches')}>
        <List>
          {matches.map((m) => (
            <PlayedMatch key={m.id ?? m.gameId} match={m} isStaff={role.isStaff} />
          ))}
        </List>
      </Section>
    </DetailScreen>
  )
}
