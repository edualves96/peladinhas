// What 5aside costs. The app and the public pages (site/) both read it from here, so they can't say different prices.
// The database sets what's really charged, with the same numbers: private.plan_cents() and private.tournament_cents().
// It imports nothing, because the public pages are made outside the app.

export const TRIAL_DAYS = 15
export const MONTH_CENTS = 1000
/** For each month of 5 extra places. */
export const PACK_CENTS = 300
export const PLACES_PER_PACK = 5
/** In every team, before any pack. The same as private.member_limit(). */
export const BASE_PLACES = 15
export const MAX_PACKS = 3

/** People in the team, and what a month costs. */
export const TEAM_SIZES = Array.from({ length: MAX_PACKS + 1 }, (_, packs) => ({ people: BASE_PLACES + packs * PLACES_PER_PACK, cents: MONTH_CENTS + packs * PACK_CENTS }))

export const MIN_PLACES = 10
export const MAX_TEAMS = 32

/** €10 up to 10 teams, and €1 for every 2 after that. */
export const tournamentCents = (teams: number) => 1000 + 100 * Math.ceil((Math.max(teams, MIN_PLACES) - MIN_PLACES) / 2)

/** From the fewest teams to the most, without every size in between. */
export const TOURNAMENT_SIZES = [MIN_PLACES, 12, 16, 20, 24, MAX_TEAMS].map((teams) => ({ teams, cents: tournamentCents(teams) }))

/** "€5", "€0,83", "€12,50" */
export function euros(cents: number): string {
  const whole = cents % 100 === 0
  const value = whole ? String(cents / 100) : (cents / 100).toFixed(2).replace('.', ',')
  return `€${value}`
}
