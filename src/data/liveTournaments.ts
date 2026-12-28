import { supabase } from '@/lib/supabase'
import { done, must } from './live'
import { RefusedError } from './teams'
import type { MyTournamentVM, TableRowVM, TournamentDetails, TournamentFormat, TournamentInviteVM, TournamentMatchVM, TournamentPlan, TournamentRequestVM, TournamentResultInput, TournamentSummary, TournamentVM } from './tournaments'

// Tournaments, from the real database. The first three work without an account.

/** starts_on becomes startsOn. Only the first level: what's inside has its own turn, because ids are also names there. */
export function camel<T extends object>(row: object): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()), value])) as T
}

interface Facts {
  teams: object[]
  matches: object[]
  table: object[]
}

const toTournament = <T extends TournamentVM>({ teams, matches, table, ...row }: Facts): T =>
  ({ ...camel<object>(row), teams, matches: matches.map((m) => camel<TournamentMatchVM>(m)), table: table.map((r) => camel<TableRowVM>(r)) }) as unknown as T

/** 'same' when there's nothing newer than what the screen already has. */
export async function getTournamentPage(code: string, seen?: number): Promise<TournamentVM | 'same'> {
  // The page doesn't exist: must() would let null through.
  const row = must(await supabase.rpc('tournament_page', { p_code: code, p_seen: seen })) as unknown as (Facts & { same?: true }) | null
  if (!row) throw new RefusedError('tournament_not_found')
  return row.same ? 'same' : toTournament<TournamentVM>(row)
}

export async function getTournamentInvite(code: string): Promise<TournamentInviteVM> {
  const row = must(await supabase.rpc('tournament_invite', { p_code: code })) as object | null
  if (!row) throw new RefusedError('tournament_invite_not_found')
  return camel<TournamentInviteVM>(row)
}

export const acceptTournamentInvite = async (code: string, name: string) => done(await supabase.rpc('accept_tournament_invite', { p_code: code, p_name: name }))

export const claimTournamentTeam = async (code: string) => done(await supabase.rpc('claim_tournament_team', { p_code: code }))

export const getMyTournaments = async () => (must(await supabase.rpc('my_tournaments')) as object[]).map((row) => camel<TournamentSummary>(row))

export async function getMyTournament(id: string): Promise<MyTournamentVM> {
  const result = await supabase.rpc('my_tournament', { p_id: id })
  // 22P02: the link has something that isn't an id at all.
  if (result.error?.code === '22P02') throw new RefusedError('tournament_not_found')
  const { request, invites, ...row } = must(result) as unknown as Facts & { request: object | null; invites: Record<string, object> }
  return {
    ...toTournament<MyTournamentVM>(row),
    request: request && camel<TournamentRequestVM>(request),
    invites: Object.fromEntries(Object.entries(invites).map(([team, invite]) => [team, camel<{ code: string; acceptedBy: string | null; confirmed: boolean }>(invite)])),
  }
}

export const createTournament = async ({ name, venue, address, startsOn, format, adult }: TournamentDetails & { format: TournamentFormat; adult: boolean }) =>
  must(await supabase.rpc('create_tournament', { p_name: name, p_venue: venue, p_address: address, p_starts_on: startsOn, p_format: format, p_adult: adult }))

export const updateTournament = async (id: string, { name, venue, address, startsOn }: TournamentDetails) =>
  done(await supabase.rpc('update_tournament', { p_id: id, p_name: name, p_venue: venue, p_address: address, p_starts_on: startsOn }))

/** Makes the matches and their times. shuffle: draws again, instead of keeping everyone's place. */
export const planTournament = async (id: string, plan: TournamentPlan, shuffle: boolean) =>
  done(
    await supabase.rpc('plan_tournament', {
      p_id: id,
      p_format: plan.format,
      p_legs: plan.legs,
      p_groups: plan.groupCount,
      p_through: plan.through,
      p_third: plan.thirdPlace,
      p_starts_on: plan.startsOn,
      p_first_time: plan.firstTime,
      p_last_time: plan.lastTime,
      p_weekly: plan.weekly,
      p_pitches: plan.pitches,
      p_minutes: plan.matchMinutes,
      p_gap: plan.gapMinutes,
      p_shuffle: shuffle,
    }),
  )

export const swapTeams = async (id: string, first: string, second: string) => done(await supabase.rpc('swap_tournament_teams', { p_id: id, p_first: first, p_second: second }))
export const setPrizes = async (id: string, prizes: string[]) => done(await supabase.rpc('set_tournament_prizes', { p_id: id, p_prizes: prizes }))
export const orderLevelTeams = async (id: string, teams: string[]) => done(await supabase.rpc('order_level_teams', { p_id: id, p_team_ids: teams }))
export const requestTournament = async (id: string, teams: number, consent: boolean) => done(await supabase.rpc('request_tournament', { p_id: id, p_teams: teams, p_consent: consent }))
export const cancelTournament = async (id: string, cancelled: boolean) => done(await supabase.rpc('cancel_tournament', { p_id: id, p_cancelled: cancelled }))
export const deleteTournament = async (id: string) => done(await supabase.rpc('delete_tournament', { p_id: id }))

export const addTeams = async (id: string, names: string[]) => done(await supabase.rpc('add_tournament_teams', { p_id: id, p_names: names }))
export const renameTeam = async (teamId: string, name: string) => done(await supabase.rpc('rename_tournament_team', { p_team_id: teamId, p_name: name }))
export const removeTeam = async (teamId: string) => done(await supabase.rpc('remove_tournament_team', { p_team_id: teamId }))
export const confirmTeam = async (teamId: string, confirmed: boolean) => done(await supabase.rpc('confirm_tournament_team', { p_team_id: teamId, p_confirmed: confirmed }))
export const renewTeamInvite = async (teamId: string) => done(await supabase.rpc('renew_tournament_invite', { p_team_id: teamId }))
export const withdrawTeam = async (teamId: string, left: boolean) => done(await supabase.rpc('withdraw_tournament_team', { p_team_id: teamId, p_left: left }))

export const moveMatch = async (matchId: string, date: string, time: string, pitch: number) =>
  done(await supabase.rpc('move_tournament_match', { p_match_id: matchId, p_date: date, p_time: time, p_pitch: pitch }))

export const saveTournamentResult = async (matchId: string, { home, away, homePens, awayPens, noShow, version }: TournamentResultInput) =>
  done(
    await supabase.rpc('save_tournament_result', {
      p_match_id: matchId,
      p_home: home,
      p_away: away,
      p_version: version,
      p_home_pens: homePens ?? undefined,
      p_away_pens: awayPens ?? undefined,
      p_no_show: noShow ?? undefined,
    }),
  )
export const clearTournamentResult = async (matchId: string, version: number) => done(await supabase.rpc('clear_tournament_result', { p_match_id: matchId, p_version: version }))
