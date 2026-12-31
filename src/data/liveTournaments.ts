import { supabase } from '@/lib/supabase'
import type { ExternalTournamentVM } from './externals'
import { done, must } from './live'
import { RefusedError } from './teams'
import type { HelperInviteVM, ListedTournamentVM, MatchStep, MyTournamentVM, TableRowVM, TournamentDetails, TournamentFormat, TournamentInviteVM, TournamentMatchVM, TournamentPlan, TournamentRequestVM, TournamentResultInput, TournamentSummary, TournamentVM } from './tournaments'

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

/** Everyone's list, for someone logged in. */
export const getTournamentList = async () =>
  (must(await supabase.rpc('tournament_list')) as { matches: object[] }[]).map(({ matches, ...row }): ListedTournamentVM => ({ ...camel<Omit<ListedTournamentVM, 'matches'>>(row), matches: matches.map((m) => camel<TournamentMatchVM>(m)) }))

/** The ones played outside 5aside, for someone logged in. */
export const getExternalTournaments = async () => (must(await supabase.rpc('external_tournaments')) as object[]).map((row) => camel<ExternalTournamentVM>(row))

/** showScorers: whether everyone sees the names of who scores. listed: whether it's on everyone's list. Both can change later. */
export const createTournament = async ({ name, venue, address, startsOn, format, adult, showScorers, listed }: TournamentDetails & { format: TournamentFormat; adult: boolean; showScorers: boolean; listed: boolean }) =>
  must(await supabase.rpc('create_tournament', { p_name: name, p_venue: venue, p_address: address, p_starts_on: startsOn, p_format: format, p_adult: adult, p_show_scorers: showScorers, p_listed: listed }))

export const listTournament = async (id: string, listed: boolean) => done(await supabase.rpc('list_tournament', { p_id: id, p_listed: listed }))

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
      p_parts: plan.parts,
      p_break: plan.breakMinutes,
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

/** Which 5aside team it is, one that I run. It gets the tournament's games. Null takes them out again. */
export const linkTeam = async (entryId: string, teamId: string | null) => done(await supabase.rpc('link_tournament_team', { p_entry_id: entryId, p_team_id: teamId ?? undefined }))
/** What each team pays the organiser. Zero is the same as not saying. */
export const setEntryPrice = async (id: string, cents: number) => done(await supabase.rpc('set_tournament_entry', { p_id: id, p_cents: cents }))
export const markPaid = async (teamId: string, paid: boolean) => done(await supabase.rpc('mark_tournament_paid', { p_team_id: teamId, p_paid: paid }))

export const moveMatch = async (matchId: string, date: string, time: string, pitch: number) =>
  done(await supabase.rpc('move_tournament_match', { p_match_id: matchId, p_date: date, p_time: time, p_pitch: pitch }))

/** One step of a match being played, or one back. from: what was on the screen, so that two people tapping the same don't skip one. */
export const runMatch = async (matchId: string, version: number, from: MatchStep, to: MatchStep) =>
  done(await supabase.rpc('run_tournament_match', { p_match_id: matchId, p_version: version, p_from: from, p_to: to }))

export const saveTournamentResult = async (matchId: string, { home, away, homePens, awayPens, noShow, scorers, version }: TournamentResultInput) =>
  done(
    await supabase.rpc('save_tournament_result', {
      p_match_id: matchId,
      p_home: home,
      p_away: away,
      p_version: version,
      p_home_pens: homePens ?? undefined,
      p_away_pens: awayPens ?? undefined,
      p_no_show: noShow ?? undefined,
      p_scorers: scorers.map(({ side, name, goals }) => ({ side, name, goals })),
    }),
  )
export const clearTournamentResult = async (matchId: string, version: number) => done(await supabase.rpc('clear_tournament_result', { p_match_id: matchId, p_version: version }))

export const showScorers = async (id: string, show: boolean) => done(await supabase.rpc('show_tournament_scorers', { p_id: id, p_show: show }))
/** Corrects a name in all of a team's matches. An empty one takes it out: the goals stay, without a name. */
export const renameScorer = async (teamId: string, name: string, newName: string) => done(await supabase.rpc('rename_tournament_scorer', { p_team_id: teamId, p_name: name, p_new_name: newName }))

export const addHelper = async (id: string, name: string) => done(await supabase.rpc('add_tournament_helper', { p_id: id, p_name: name }))
export const removeHelper = async (helperId: string) => done(await supabase.rpc('remove_tournament_helper', { p_helper_id: helperId }))
export const acceptHelp = async (code: string) => must(await supabase.rpc('accept_tournament_help', { p_code: code }))
export const stopHelping = async (id: string) => done(await supabase.rpc('leave_tournament_help', { p_id: id }))

export async function getHelperInvite(code: string): Promise<HelperInviteVM> {
  const row = must(await supabase.rpc('tournament_helper_invite', { p_code: code })) as object | null
  if (!row) throw new RefusedError('helper_invite_not_found')
  return camel<HelperInviteVM>(row)
}
