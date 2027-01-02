import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { List, Loading, RowArrow, Section } from '@/components/bits'
import { IconCup } from '@/components/icons'
import { SecondaryButton } from '@/components/ui'
import { hasBegun, isPlayed, isPlaying, PHASES, type ListedTournamentVM, type TournamentMatchVM, type TournamentPhase } from '@/data/tournaments'
import { useTournamentList } from './hooks'
import { MatchRow } from './parts'
import { bestText, namesOf, placeText, whenText } from './text'

/** Everyone's tournaments: the ones that are on, the next ones, and the ones that have just ended. Only those whose organiser chose to be here. */
export function TournamentList() {
  const { t } = useTranslation()
  const query = useTournamentList()
  const list = query.data
  if (!list) return <Loading query={query} />
  if (list.length === 0) return <p className="m-0 text-base text-muted">{t('tournament.list.empty')}</p>
  return PHASES.map((phase) => <Phase key={phase} phase={phase} list={list.filter((x) => x.phase === phase)} />)
}

/** The rest comes with a tap. */
const FIRST = 6

function Phase({ phase, list }: { phase: TournamentPhase; list: ListedTournamentVM[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  if (list.length === 0) return null
  return (
    <Section title={t(`tournament.list.${phase}`)}>
      <List as="ul">
        {(all ? list : list.slice(0, FIRST)).map((x) => (
          <li key={x.code}>
            <Row tournament={x}>
              {phase === 'now' && <NowRow tournament={x} />}
              {phase === 'over' && <OverRow tournament={x} />}
            </Row>
          </li>
        ))}
      </List>
      {!all && list.length > FIRST && (
        <SecondaryButton type="button" onClick={() => setAll(true)}>
          {t('tournament.list.more', { count: list.length - FIRST })}
        </SecondaryButton>
      )}
    </Section>
  )
}

/** The whole row opens the tournament's page, but only the name is the link, so that a screen reader doesn't read everything as one. */
function Row({ tournament, children }: { tournament: ListedTournamentVM; children: ReactNode }) {
  const { t } = useTranslation()
  const { code, name, venue, format, teamCount, phase } = tournament
  return (
    <article className="relative flex flex-col gap-2 px-3.5 py-3 hover:bg-surface-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="m-0 break-words text-base font-semibold">
            <Link to="/torneio/$code" params={{ code }} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent">
              {name}
            </Link>
          </h3>
          <p className="m-0 mt-0.5 break-words text-sm text-muted">
            <span className={phase === 'soon' ? 'font-semibold text-soft' : ''}>{whenText(t, tournament)}</span> · {[venue, t(`tournament.formatShort.${format}`), t('tournament.teams', { count: teamCount })].join(' · ')}
          </p>
        </div>
        <RowArrow />
      </div>
      {children}
    </article>
  )
}

function Matches({ label, tournament, matches, live = false }: { label: string; tournament: ListedTournamentVM; matches: TournamentMatchVM[]; live?: boolean }) {
  if (matches.length === 0) return null
  return (
    <div className="border-t border-line pt-2">
      <h4 className={`m-0 text-sm font-semibold ${live ? 'text-accent' : 'text-soft'}`}>{label}</h4>
      <ul className="m-0 list-none p-0">
        {matches.map((m) => (
          <li key={m.id}>
            <MatchRow tournament={tournament} match={m} showDay={tournament.firstDay !== tournament.lastDay} flat />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What's being played, or what's next when nothing is, and the last results. */
function NowRow({ tournament }: { tournament: ListedTournamentVM }) {
  const { t } = useTranslation()
  const { matches } = tournament
  const playing = matches.filter((m) => isPlaying(tournament, m))
  return (
    <>
      <Matches label={t('tournament.play.now')} tournament={tournament} matches={playing} live />
      {playing.length === 0 && <Matches label={t('tournament.list.next')} tournament={tournament} matches={matches.filter((m) => !hasBegun(m))} />}
      <Matches label={t('tournament.list.results')} tournament={tournament} matches={matches.filter(isPlayed).toReversed()} />
      <Best tournament={tournament} />
    </>
  )
}

/** Who won, the final and the best scorer. */
function OverRow({ tournament }: { tournament: ListedTournamentVM }) {
  const { t } = useTranslation()
  const { podium, matches } = tournament
  const names = namesOf(tournament)
  const winner = names.get(podium[1] ?? '')
  const others = [2, 3].flatMap((place) => (podium[place] ? `${placeText(place)} ${names.get(podium[place])}` : []))
  return (
    <>
      {winner ? (
        <div className="flex items-start gap-2 border-t border-line pt-2">
          <IconCup className="shrink-0 text-accent" />
          <p className="m-0 min-w-0 flex-1 break-words">
            <span className="sr-only">{t('tournament.list.winner')} </span>
            <strong className="block text-base font-semibold">{winner}</strong>
            {others.length > 0 && <span className="block text-sm text-muted">{others.join(' · ')}</span>}
          </p>
        </div>
      ) : (
        <p className="m-0 border-t border-line pt-2 text-sm text-muted">{t('tournament.list.noWinner')}</p>
      )}
      <Matches label={t('tournament.round.2')} tournament={tournament} matches={matches} />
      <Best tournament={tournament} />
    </>
  )
}

function Best({ tournament }: { tournament: ListedTournamentVM }) {
  const { t } = useTranslation()
  const { best } = tournament
  if (!best?.length) return null
  const goals = t('result.goals', { count: best[0]!.goals })
  return (
    <p className="m-0 break-words border-t border-line pt-2 text-sm text-muted">
      {t('tournament.list.best', { count: best.length })} <strong className="font-semibold text-ink">{bestText(t, tournament)}</strong>, {best.length > 1 ? t('tournament.list.each', { goals }) : goals}
    </p>
  )
}
