import { supabase } from '@/lib/supabase'
import type { ExternalTournamentVM } from './externals'
import { done, must } from './live'
import { toPlan, toRequest, type PlanRow, type RequestRow } from './livePlan'
import { camel } from './liveTournaments'
import type { Activation, CoachChat, CoachRecord, CoachState, LogEntry, ManagedTeam, ManagedTeamDetail, ManagedTournament, ManagedTournamentDetail, Manager, Stats, TournamentActivation, TournamentPayment } from './managers'
import { RefusedError } from './teams'
import type { TournamentRequestVM } from './tournaments'

// The dashboard, from the real database. Every one of these checks there who's asking.

interface TeamRow extends PlanRow {
  city: string
  created_at: string
  admin: { name: string; email: string }
  request: RequestRow | null
}


const toTeam = (row: TeamRow): ManagedTeam => ({ plan: toPlan(row), city: row.city, createdAt: row.created_at, admin: row.admin, request: row.request && toRequest(row.request) })
const toLog = (row: object) => camel<LogEntry>(row)

export async function getStats(): Promise<Stats> {
  const { launch_day, active_teams, active_people, ...row } = must(await supabase.rpc('manager_stats')) as unknown as Omit<Stats, 'launchDay' | 'activeTeams' | 'activePeople'> & {
    launch_day: string | null
    active_teams: number
    active_people: Stats['activePeople']
  }
  return { ...row, launchDay: launch_day, activeTeams: active_teams, activePeople: active_people }
}

export const getManagedTeams = async () => (must(await supabase.rpc('manager_teams')) as unknown as TeamRow[]).map(toTeam)

export async function getManagedTeam(teamId: string): Promise<ManagedTeamDetail> {
  const result = await supabase.rpc('manager_team', { p_team_id: teamId })
  // 22P02: the link has something that isn't an id at all.
  if (result.error?.code === '22P02') throw new RefusedError('team_not_found')
  const row = must(result) as unknown as TeamRow & { launched: boolean; log: object[] }
  return { ...toTeam(row), launched: row.launched, log: row.log.map(toLog) }
}

export const getLog = async () => (must(await supabase.rpc('manager_log')) as unknown as object[]).map(toLog)

/** 'already' when this same activation had gone through before. */
export const activatePlan = async ({ id, teamId, months, packs, free, cents, note, requestId }: Activation) =>
  must(
    await supabase.rpc('activate_plan', { p_id: id, p_team_id: teamId, p_months: months, p_packs: packs, p_free: free, p_cents: cents, p_note: note, p_request_id: requestId ?? undefined }),
  ) as 'done' | 'already'

export const endPlan = async (teamId: string, note: string) => done(await supabase.rpc('end_plan', { p_team_id: teamId, p_note: note }))
export const refundByHand = async (paymentId: string, cents: number, note: string) => done(await supabase.rpc('refund_by_hand', { p_payment_id: paymentId, p_cents: cents, p_note: note }))
export const dismissRequest = async (requestId: string) => done(await supabase.rpc('dismiss_plan_request', { p_request_id: requestId }))

export const getManagers = async (): Promise<Manager[]> => must(await supabase.rpc('list_managers')).map((m) => ({ id: m.id, name: m.name, email: m.email, isOwner: m.is_owner }))
export const addManager = async (email: string) => done(await supabase.rpc('add_manager', { p_email: email }))
export const removeManager = async (userId: string) => done(await supabase.rpc('remove_manager', { p_user_id: userId }))

// ---------- tournaments ----------

type TournamentRow = object & { request: object | null }

const toTournament = <T extends ManagedTournament>({ request, ...row }: TournamentRow): T => ({ ...camel<object>(row), request: request && camel<TournamentRequestVM>(request) }) as T

export const getManagedTournaments = async () => (must(await supabase.rpc('manager_tournaments')) as unknown as TournamentRow[]).map((row) => toTournament<ManagedTournament>(row))

export async function getManagedTournament(id: string): Promise<ManagedTournamentDetail> {
  const result = await supabase.rpc('manager_tournament', { p_id: id })
  if (result.error?.code === '22P02') throw new RefusedError('tournament_not_found')
  const { payments, log, ...row } = must(result) as unknown as TournamentRow & { payments: object[]; log: object[] }
  return { ...toTournament<ManagedTournamentDetail>(row), payments: payments.map((p) => camel<TournamentPayment>(p)), log: log.map(toLog) }
}

/** 'already' when this same activation had gone through before. */
export const activateTournament = async ({ id, tournamentId, places, cents, note, requestId }: TournamentActivation) =>
  must(await supabase.rpc('activate_tournament', { p_id: id, p_tournament_id: tournamentId, p_teams: places, p_cents: cents, p_note: note, p_request_id: requestId ?? undefined })) as 'done' | 'already'

export const dismissTournamentRequest = async (requestId: string) => done(await supabase.rpc('dismiss_tournament_request', { p_request_id: requestId }))
export const refundTournament = async (paymentId: string, cents: number, note: string) => done(await supabase.rpc('refund_tournament', { p_payment_id: paymentId, p_cents: cents, p_note: note }))
export const stopTournament = async (tournamentId: string, stopped: boolean, note: string) => done(await supabase.rpc('stop_tournament', { p_tournament_id: tournamentId, p_stopped: stopped, p_note: note }))

/** isNew: changing one that someone else has just removed is refused, and doesn't bring it back. */
export const saveExternalTournament = async ({ id, name, place, firstDay, lastDay, link, info }: ExternalTournamentVM, isNew: boolean) =>
  done(await supabase.rpc('save_external_tournament', { p_id: id, p_new: isNew, p_name: name, p_place: place, p_first_day: firstDay, p_last_day: lastDay, p_link: link ?? undefined, p_info: info }))
export const removeExternalTournament = async (id: string) => done(await supabase.rpc('remove_external_tournament', { p_id: id }))

// ---------- The Coach ----------

export const getCoachRecord = async () => camel<CoachRecord>(must(await supabase.rpc('manager_coach')) as object)

/** The latest conversations, or the ones from before a moment. */
export const getCoachChats = async (before?: string) => (must(await supabase.rpc('manager_coach_chats', { p_before: before })) as unknown as object[]).map((chat) => camel<CoachChat>(chat))

export const setCoachState = async (state: CoachState) => done(await supabase.rpc('set_coach_state', { p_state: state }))
