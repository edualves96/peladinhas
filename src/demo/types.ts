import type { Database } from '@/lib/database.types'
import type { ShareStatus } from '@/data/money'
import type { Position } from '@/lib/positions'

// Demo build only. The demo keeps one in-browser "database" shaped after the tables in
// docs/ARCHITECTURE.md, so the screens built on it carry over when each milestone moves
// its data to Supabase.

export type { Position } from '@/lib/positions'
export type RsvpStatus = 'going' | 'maybe' | 'not_going'
export type Profile = Database['public']['Tables']['profiles']['Row']

export interface DemoTeam {
  id: string
  name: string
  city: string
  admin_id: string
  captain_id: string
  max_members: number
  created_at: string
  trial_ends_at: string
  /** For invite links. The sample team's code is fixed (see inviteCodeOf). */
  invite_code?: string
}

export interface DemoMember {
  team_id: string
  user_id: string
  joined_at: string
}

/** The captain's player score, 1 to 10. Only the captain and admin can read it. */
export interface DemoRating {
  team_id: string
  user_id: string
  score: number
  rated_by: string
  updated_at: string
}

export interface DemoVenue {
  id: string
  team_id: string
  name: string
  area: string
  surface: string
  /** Typed in the app. Missing in the sample data, which only has an area. */
  address?: string
  /** Where it is, once it's marked on the map. */
  pin?: { lat: number; lon: number }
}

export interface DemoEvent {
  id: string
  team_id: string
  kind: 'game' | 'training'
  starts_at: string
  ends_at: string
  venue_id: string
  min_players: number
  cost_cents: number
  rsvp_deadline: string
  /** Shown as text, e.g. "todas as quintas". Empty for a one-off game. */
  repeats: string
  /** The later fields are missing in data saved before games could be edited. */
  series_id?: string | null
  deadline_hours?: number
  cancelled?: boolean
}

export interface DemoRsvp {
  event_id: string
  user_id: string
  status: RsvpStatus
  updated_at: string
  late?: boolean
}

/** Someone playing one game without being a member. Counts toward "Vou", never toward the limit. */
export interface DemoGuest {
  id: string
  event_id: string
  name: string
  position: Position | null
  /** Set when the guest came from "find a player". */
  user_id: string | null
  added_by: string
}

/** Players elsewhere in the app with "Aberto para jogo" switched on. */
export interface DemoOpenPlayer {
  id: string
  display_name: string
  position: Position
  distance_km: number
  /** Missing in data saved before M6, which had this instead. */
  games?: number
  attendance_pct?: number
}

export interface DemoInvite {
  id: string
  event_id: string
  invited_user_id: string
  status: 'pending' | 'accepted' | 'full' | 'removed'
  created_at: string
}

/** Sides for one game: people's ids, or guests' for the friends someone brought. */
export interface DemoLineup {
  event_id: string
  bibs: string[]
  no_bibs: string[]
  /** The friends' names, by id. Missing in what was saved before M7. */
  guests?: Record<string, string>
  confirmed_at: string
}

export interface DemoPoll {
  id: string
  team_id: string
  created_by: string
  question: string
  closes_at: string
  created_at: string
  reminded_at?: string
}

export interface DemoPollOption {
  id: string
  poll_id: string
  label: string
  position: number
}

export interface DemoPollVote {
  poll_id: string
  user_id: string
  option_id: string
}

/** Pretend: nothing is charged. */
export interface DemoPlanPayment {
  id: string
  team_id: string
  payer_id: string
  months: number
  packs: number
  cents: number
  paid_at: string
}

export interface DemoExpense {
  id: string
  team_id: string
  /** Null when it's the plan's cost. */
  event_id: string | null
  plan_payment_id?: string
  description: string
  total_cents: number
  paid_by: string
  created_at: string
  /** Missing in data saved before M5: whoever paid was also the one who wrote it down. */
  created_by?: string
  reminded_at?: string
}

export interface DemoShare {
  id: string
  expense_id: string
  user_id: string | null
  guest_id: string | null
  amount_cents: number
  status: ShareStatus
  /** Whether they said "Já paguei", to go back to when a confirmation is undone. */
  claimed?: boolean
  /** Missing in data saved before M5, where each guest had a row of their own. */
  plays?: boolean
  guests?: number
}

/** "Aberto para jogo" settings, plus a made-up history so the profile isn't empty. */
export interface DemoPrefs {
  user_id: string
  open_for_match: boolean
  max_distance_km: 2 | 5 | 10
  /** 0 = Monday. */
  available_days: number[]
  area_label: string
  /** Missing until they choose it on the map. */
  point?: { lat: number; lon: number }
  /** They've said they're 18 or older. */
  adult?: boolean
  past_games: number
  attendance_pct: number | null
}

export interface DemoDb {
  profiles: Record<string, Profile>
  teams: DemoTeam[]
  members: DemoMember[]
  ratings: DemoRating[]
  venues: DemoVenue[]
  events: DemoEvent[]
  rsvps: DemoRsvp[]
  guests: DemoGuest[]
  openPlayers: DemoOpenPlayer[]
  invites: DemoInvite[]
  lineups: DemoLineup[]
  polls: DemoPoll[]
  pollOptions: DemoPollOption[]
  pollVotes: DemoPollVote[]
  /** In the order they were made. Missing in data saved before M8. */
  plan_payments?: DemoPlanPayment[]
  expenses: DemoExpense[]
  shares: DemoShare[]
  prefs: DemoPrefs[]
  /** Games already reminded, as "event:<id>". Nothing is really sent. */
  reminders: string[]
}

export interface DemoState {
  version: 3
  /** When the sample data was last lined up with today (see rollForward). */
  anchored_at: string
  signedInAs: string | null
  /** Email to user id, for accounts made with "Criar conta". Missing in data saved before that existed. */
  accounts?: Record<string, string>
  db: DemoDb
}
