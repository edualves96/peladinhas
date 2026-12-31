import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionLabel } from '@/components/bits'
import { IconLink, IconShare } from '@/components/icons'
import { groupLetter, groupsOf, isPlayed, isPlaying, knockoutRounds, matchStep, winnerOf, type MatchesFrom, type TournamentMatchVM, type TournamentVM } from '@/data/tournaments'
import { dateValue, longDate, time } from '@/lib/format'
import { shareLink } from '@/lib/share'
import { Minute } from './Playing'
import { TopScorers } from './Scorers'
import { dayText, goalsText, knockoutText, namesOf, placeText, roundText, scorerText, sideText } from './text'

// What both the public page and the organiser's screens show: matches, tables, the knockout and the prizes.

interface Shown {
  tournament: TournamentVM
  /** The organiser's: each match opens, to write its result or move it. */
  id?: string
  /** A team to point out. */
  team?: string
}

/** One match: when and where, then the two teams, one above the other, and the score. It says the round, or the day where that isn't above it. flat: inside a card that already says what these are, without a box of its own. */
export function MatchRow({ tournament, id, match, showDay = false, flat = false, team }: Omit<Shown, 'tournament'> & { tournament: MatchesFrom; match: TournamentMatchVM; showDay?: boolean; flat?: boolean }) {
  const { t } = useTranslation()
  const names = namesOf(tournament)
  const winner = isPlayed(match) ? winnerOf(match) : null
  const playing = isPlaying(tournament, match)
  const side = (which: 'home' | 'away') => {
    const [known, from, goals, pens] = which === 'home' ? [match.home, match.homeFrom, match.homeGoals, match.homePens] : [match.away, match.awayFrom, match.awayGoals, match.awayPens]
    const lost = winner !== null && winner !== which
    const scorers = (tournament.scorers ?? []).filter((s) => s.match === match.number && s.side === which)
    return (
      <span className="flex items-baseline justify-between gap-3">
        <span className={`min-w-0 break-words ${known ? (lost ? 'text-soft' : 'font-semibold') : 'text-muted'} ${known && known === team ? 'text-accent' : ''}`}>
          {sideText(t, names, known, from)}
          {match.noShow === which && <span className="text-xs font-normal text-muted"> · {t('tournament.noShow')}</span>}
          {scorers.length > 0 && <span className="block text-xs font-normal leading-snug text-soft">{scorers.map((s) => (s.goals > 1 ? t('result.scorerMany', { name: scorerText(t, s.name), goals: s.goals }) : scorerText(t, s.name))).join(', ')}</span>}
        </span>
        <span className={`shrink-0 tabular-nums ${lost ? 'text-soft' : 'font-bold'}`}>{goalsText(goals, pens)}</span>
      </span>
    )
  }
  const content = (
    <>
      <span className={`w-14 shrink-0 ${flat ? '' : 'text-center'}`}>
        <span className={`block font-display text-xl font-bold leading-none tabular-nums ${playing ? 'text-accent' : ''}`}>{playing ? <Minute tournament={tournament} match={match} /> : time(match.startsAt)}</span>
        <span className="mt-1 block text-[11px] text-muted">{t('tournament.pitch', { number: match.pitch })}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[15px] leading-snug">
        {side('home')}
        {side('away')}
        <span className="text-xs text-muted">
          {playing && !flat && <span className="font-semibold text-accent">{t('tournament.play.now')} · </span>}
          {playing && tournament.parts === 2 && `${t(`tournament.play.step.${matchStep(match) as 'first'}`)} · `}
          {t('tournament.match', { number: match.number })} · {showDay ? dayText(dateValue(match.startsAt)) : roundText(t, match, tournament.format)}
        </span>
      </span>
    </>
  )
  const box = `flex items-center gap-2.5 py-2.5 ${flat ? '' : `rounded-xl border bg-surface pl-1.5 pr-3 ${playing ? 'border-accent' : 'border-line'}`}`
  return id ? (
    <Link to="/torneios/$id/jogo/$matchId" params={{ id, matchId: match.id }} className={`${box} ${playing ? '' : 'hover:border-muted'}`}>
      {content}
    </Link>
  ) : (
    <div className={box}>{content}</div>
  )
}

/** Matches by day. */
export function MatchDays({ matches, ...shown }: Shown & { matches: TournamentMatchVM[] }) {
  const days = [...new Set(matches.map((m) => dateValue(m.startsAt)))]
  return days.map((day) => (
    <section key={day} className="flex flex-col gap-1.5">
      <h3 className="m-0 text-[13px] font-semibold text-soft">{longDate(`${day}T12:00:00Z`)}</h3>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {matches
          .filter((m) => dateValue(m.startsAt) === day)
          .map((m) => (
            <li key={m.id}>
              <MatchRow {...shown} match={m} />
            </li>
          ))}
      </ul>
    </section>
  ))
}

/** The ones being played now, if any, before everything else. */
export function PlayingNow({ matches, ...shown }: Shown & { matches: TournamentMatchVM[] }) {
  const { t } = useTranslation()
  if (matches.length === 0) return null
  return (
    <section aria-label={t('tournament.play.now')} className="flex flex-col gap-1.5">
      <SectionLabel className="!text-accent">{t('tournament.play.now')}</SectionLabel>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {matches.map((m) => (
          <li key={m.id}>
            <MatchRow {...shown} match={m} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** More than this, and what's still to play and the results take turns, or the results would be too far down. */
const SHORT_LIST = 8

/** What's being played, then what's still to play, and then the results, the latest first. */
export function MatchList(shown: Shown) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<'toPlay' | 'results'>('toPlay')
  const matches = shown.team ? shown.tournament.matches.filter((m) => m.home === shown.team || m.away === shown.team) : shown.tournament.matches
  const playing = matches.filter((m) => isPlaying(shown.tournament, m))
  const lists = { toPlay: matches.filter((m) => !isPlayed(m) && !playing.includes(m)), results: matches.filter(isPlayed).toReversed() }
  const parts = (['toPlay', 'results'] as const).filter((part) => lists[part].length > 0)
  const takesTurns = parts.length > 1 && matches.length > SHORT_LIST
  return (
    <>
      <PlayingNow {...shown} matches={playing} />
      {takesTurns && (
        <div role="group" aria-label={t('tournament.matches')} className="grid grid-cols-2 gap-1.5 lg:max-w-sm">
          {parts.map((part) => (
            <button
              key={part}
              type="button"
              aria-pressed={part === chosen}
              onClick={() => setChosen(part)}
              className={`h-11 rounded-[10px] border text-sm font-semibold ${part === chosen ? 'border-accent text-accent' : 'border-line text-soft hover:border-muted hover:text-ink'}`}
            >
              {t(`tournament.${part}`)} ({lists[part].length})
            </button>
          ))}
        </div>
      )}
      {parts
        .filter((part) => !takesTurns || part === chosen)
        .map((part) => (
          <section key={part} aria-label={t(`tournament.${part}`)} className="flex flex-col gap-2.5">
            {!takesTurns && <SectionLabel>{t(`tournament.${part}`)}</SectionLabel>}
            <MatchDays {...shown} matches={lists[part]} />
          </section>
        ))}
    </>
  )
}

const COLUMNS = ['played', 'won', 'drawn', 'lost', 'difference', 'points'] as const
/** On the narrowest phones the names need the room more than these do. */
const narrow = (column: (typeof COLUMNS)[number]) => (['won', 'drawn', 'lost'].includes(column) ? 'max-[359px]:hidden' : '')

/** One table for each group. The line under the last team that goes through is lime. */
export function Tables({ tournament, team }: Shown) {
  const { t } = useTranslation()
  const names = namesOf(tournament)
  const left = new Set(tournament.teams.filter((x) => x.left).map((x) => x.id))
  const inGroups = tournament.format === 'groups'
  return (
    <div className="grid gap-3.5 lg:grid-cols-2">
      {groupsOf(tournament).map((group) => {
        const rows = tournament.table.filter((row) => row.group === group)
        const title = inGroups ? t('tournament.group', { letter: groupLetter(group) }) : t('tournament.table')
        return (
          <section key={group} aria-label={title} className={`rounded-[14px] border border-line bg-surface pb-1.5 ${inGroups ? '' : 'lg:col-span-2'}`}>
            <table className="w-full table-fixed border-collapse text-sm">
              <caption className="px-3 pb-1 pt-3 text-left text-[15px] font-bold">{title}</caption>
              <thead>
                <tr className="text-[11px] text-muted">
                  <th scope="col" className="py-1.5 pl-3 text-left font-semibold">
                    {t('tournament.team')}
                  </th>
                  {COLUMNS.map((column) => (
                    <th key={column} scope="col" className={`w-8 py-1.5 text-center font-semibold last:w-10 last:pr-2 ${narrow(column)}`}>
                      <abbr title={t(`tournament.column.${column}.long`)} className="no-underline">
                        {t(`tournament.column.${column}.short`)}
                      </abbr>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.team} className={`border-t ${inGroups && i === tournament.through ? 'border-accent' : 'border-line'} ${left.has(row.team) ? 'text-muted' : ''}`}>
                    <th scope="row" className={`py-2 pl-3 pr-1 text-left font-semibold leading-tight ${row.team === team ? 'text-accent' : ''}`}>
                      <span className="flex items-baseline gap-1.5">
                        <span className="w-4 shrink-0 text-right text-xs font-normal text-muted">{row.place}</span>
                        <span className="min-w-0 break-words">
                          {names.get(row.team)}
                          {left.has(row.team) && <span className="text-xs font-normal"> · {t('tournament.left')}</span>}
                        </span>
                      </span>
                    </th>
                    {COLUMNS.map((column) => {
                      const value = column === 'difference' ? row.goalsFor - row.goalsAgainst : row[column]
                      return (
                        <td key={column} className={`py-2 text-center tabular-nums last:pr-2 ${narrow(column)} ${column === 'points' ? 'font-bold' : 'text-soft'}`}>
                          {column === 'difference' && value > 0 ? `+${value}` : value}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
      {inGroups && <p className="m-0 text-xs text-muted lg:col-span-2">{t('tournament.throughNote', { count: tournament.through })}</p>}
    </div>
  )
}

/** The knockout, round by round: one under the other on a phone, side by side on a computer. */
export function Knockout({ tournament, ...shown }: Shown) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch lg:gap-3">
      {knockoutRounds(tournament.matches).map(({ round, matches }) => (
        <section key={round} className="flex min-w-0 flex-1 flex-col gap-2">
          <SectionLabel>{knockoutText(t, round)}</SectionLabel>
          <ul className="m-0 flex flex-1 list-none flex-col gap-1.5 p-0 lg:justify-around">
            {matches.map((m) => (
              <li key={m.id} className="flex flex-col gap-1">
                {m.stage === 'third' && <span className="mt-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">{t('tournament.round.third')}</span>}
                <MatchRow {...shown} tournament={tournament} match={m} showDay />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** The places with a prize, or with a team that already has it. */
export function Prizes({ tournament }: { tournament: TournamentVM }) {
  const names = namesOf(tournament)
  const taken = Object.keys(tournament.podium).map(Number)
  const count = Math.max(tournament.prizes.length, ...taken.filter((place) => place <= 3), 0)
  if (count === 0) return null
  return (
    <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
      {Array.from({ length: count }, (_, i) => {
        const winner = names.get(tournament.podium[i + 1] ?? '')
        return (
          <li key={i} className={`flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 ${i === 0 && winner ? 'border-accent' : 'border-line'}`}>
            <span className="w-9 shrink-0 text-center font-display text-[26px] font-bold leading-none text-accent">{placeText(i + 1)}</span>
            <span className="min-w-0 flex-1 break-words text-[15px] leading-snug">
              {winner && <strong className="block">{winner}</strong>}
              <span className={winner ? 'text-[13px] text-soft' : ''}>{tournament.prizes[i] || (winner ? '' : '–')}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Sends a link by the phone's own menu or WhatsApp, or copies it. */
export function LinkButtons({ text, url, sendLabel, plain = false }: { text: string; url: string; sendLabel: string; plain?: boolean }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard?.writeText(url).catch(() => undefined)
    setCopied(true)
  }
  const button = 'flex h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] text-sm'
  const quiet = 'border border-line bg-surface font-semibold hover:border-muted'
  return (
    <div className="grid grid-cols-[1.15fr_1fr] gap-2">
      <button type="button" onClick={() => void shareLink(t('app.name'), text, url)} className={`${button} ${plain ? quiet : 'bg-accent font-bold text-bg hover:bg-accent-hover'}`}>
        <IconShare size={19} />
        {sendLabel}
      </button>
      <button type="button" onClick={() => void copy()} className={`${button} ${quiet}`}>
        <IconLink />
        {t(copied ? 'team.copied' : 'team.copy')}
      </button>
    </div>
  )
}

/** Which part of a tournament is on screen. */
export function Tabs<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-11 shrink-0 rounded-[10px] px-3 text-sm font-semibold ${o.value === value ? 'bg-surface-2 text-accent' : 'text-soft hover:bg-surface hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Matches, tables and the knockout, whichever this format has, and the scorers once there are any to see. */
export function Parts({ extra = [], children, ...shown }: Shown & { extra?: { value: string; label: string; content: ReactNode }[]; children?: ReactNode }) {
  const { t } = useTranslation()
  const { tournament } = shown
  const [chosen, choosePart] = useState<string>('matches')
  const options = [
    { value: 'matches', label: t('tournament.matches') },
    ...(tournament.format === 'knockout' ? [] : [{ value: 'table', label: t(tournament.format === 'groups' ? 'tournament.groups' : 'tournament.table') }]),
    ...(tournament.format === 'league' ? [] : [{ value: 'knockout', label: t('tournament.knockout') }]),
    ...(tournament.scorers?.length ? [{ value: 'scorers', label: t('tournament.scorers') }] : []),
    ...extra.map(({ value, label }) => ({ value, label })),
  ]
  // What was on screen may go away: the organiser hid the scorers, or took out the last prize.
  const part = options.some((o) => o.value === chosen) ? chosen : 'matches'
  return (
    <>
      <Tabs label={t('tournament.parts')} value={part} onChange={choosePart} options={options} />
      {children}
      {part === 'matches' && <MatchList {...shown} />}
      {part === 'table' && <Tables {...shown} />}
      {part === 'knockout' && <Knockout {...shown} />}
      {part === 'scorers' && <TopScorers tournament={tournament} team={shown.team} />}
      {extra.find((e) => e.value === part)?.content}
    </>
  )
}
