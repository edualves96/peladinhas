import type { TournamentFormat, TournamentMatchVM } from './tournaments'

// A tournament inside a 5aside team that plays in it (M15): each day is one of the team's games, with one or more matches.
// The organiser's changes come by themselves; the team says who's coming (docs/TOURNAMENTS.md). Only in the real app.

/** A match of ours, with our score first. */
export interface TournamentDayMatchVM extends Pick<TournamentMatchVM, 'id' | 'stage' | 'round' | 'group' | 'startsAt' | 'pitch'> {
  /** Null until it's known. Then `from` says where they come from, as in the tournament: "W7", "L7" or "1A". */
  opponent: string | null
  from: string | null
  us: number | null
  them: number | null
  usPens: number | null
  themPens: number | null
  /** Which side didn't turn up. */
  noShow: 'us' | 'them' | null
  /** Being played now. Missing in a copy from before M16. */
  playing?: boolean
}

export interface TournamentDayVM {
  /** Null once the team has been taken out of the tournament. */
  name: string | null
  /** Of the public page. */
  code: string | null
  format: TournamentFormat | null
  /** What we're called there. */
  team: string | null
  /** In the order they're played. None when it's cancelled. */
  matches: TournamentDayMatchVM[]
  /** Which team we are there, and what it pays the organiser. Captain and admin only. */
  entry?: { id: string; cents: number | null; paid: boolean }
}

/** What tournament_games() returns for one game. */
interface TournamentDayRow extends Omit<TournamentDayVM, 'matches'> {
  matches: (Pick<TournamentDayMatchVM, 'id' | 'stage' | 'round' | 'group' | 'pitch' | 'opponent' | 'from' | 'us' | 'them' | 'playing'> & { starts_at: string; us_pens: number | null; them_pens: number | null; no_show: 'us' | 'them' | null })[]
}

export function toTournamentDay(row: unknown): TournamentDayVM {
  const { matches, ...rest } = row as TournamentDayRow
  return {
    ...rest,
    matches: matches.map(({ starts_at: startsAt, us_pens: usPens, them_pens: themPens, no_show: noShow, ...match }) => ({ ...match, startsAt, usPens, themPens, noShow })),
  }
}

/** The next one to play, by the clock: a result may take a while to be written. Null after the last has started. */
export const nextMatch = ({ matches }: TournamentDayVM, now = Date.now()) => matches.find((m) => m.us === null && !m.playing && Date.parse(m.startsAt) > now) ?? null
