import type { Database } from '@/lib/database.types'
import { initials } from '@/lib/format'
import { toPosition } from '@/lib/positions'
import { supabase } from '@/lib/supabase'
import type { GameKind } from './games'
import { done, must } from './live'
import type { ShareStatus } from './money'
import { roundArea, type Band, type InviteStatus, type PlayersApi } from './players'
import type { Side } from './sides'

// Finding players, from the real database. Someone invited isn't in the team, so everything about the
// game reaches them through one function that decides what they see.

/** The generated types don't know which columns can be empty. */
type OrEmpty<T> = { [K in keyof T]: T[K] | null }

export const livePlayers: PlayersApi = {
  async getSettings() {
    const result = await supabase.from('player_locations').select('area_label, lat, lon, open_for_match, adult_at, max_distance_km, available_days').maybeSingle()
    done(result)
    const row = result.data
    return (
      row && {
        area: row.area_label,
        point: { lat: row.lat, lon: row.lon },
        open: row.open_for_match,
        adult: row.adult_at !== null,
        maxKm: row.max_distance_km as Band,
        days: row.available_days,
      }
    )
  },

  async saveArea(area, point) {
    const { lat, lon } = roundArea(point)
    done(await supabase.rpc('save_match_area', { p_area: area, p_lat: lat, p_lon: lon }))
  },
  saveSettings: async ({ open, maxKm, days, adult }) => done(await supabase.rpc('save_match_settings', { p_open: open, p_max_distance_km: maxKm, p_days: days, p_adult: adult })),
  forgetArea: async () => done(await supabase.rpc('forget_match_area')),
  markPitch: async (venueId, { lat, lon }) => done(await supabase.rpc('set_pitch_location', { p_venue_id: venueId, p_lat: lat, p_lon: lon })),

  find: async (gameId) =>
    must(await supabase.rpc('find_players', { p_event_id: gameId, p_radius_km: 10 })).map((p) => ({
      id: p.user_id,
      name: p.name,
      initials: initials(p.name),
      position: toPosition(p.position),
      games: p.games,
      upToKm: p.up_to_km as Band,
    })),
  invite: async (gameId, playerIds) => must(await supabase.rpc('invite_players', { p_event_id: gameId, p_user_ids: playerIds })),

  async getMyInvites() {
    const rows = must(await supabase.rpc('my_game_invites')) as OrEmpty<Database['public']['Functions']['my_game_invites']['Returns'][number]>[]
    return rows.map((r) => ({
      gameId: r.event_id!,
      status: r.status as InviteStatus,
      team: r.team!,
      invitedBy: r.invited_by,
      kind: r.kind as GameKind,
      startsAt: r.starts_at!,
      endsAt: r.ends_at!,
      cancelled: r.cancelled!,
      side: r.side as Side | null,
      details:
        r.venue === null
          ? null
          : {
              venue: { name: r.venue, address: r.address ?? '', pin: r.lat === null || r.lon === null ? null : { lat: r.lat, lon: r.lon } },
              eachCents: r.each_cents ?? 0,
              going: r.going ?? 0,
              minPlayers: r.min_players ?? 0,
            },
    }))
  },
  answer: async (gameId, accept) => done(await supabase.rpc('answer_player_invite', { p_event_id: gameId, p_accept: accept })),

  getMyPayments: async () =>
    must(await supabase.rpc('my_guest_payments')).map((p) => ({
      id: p.expense_id,
      gameId: p.event_id,
      team: p.team,
      kind: p.kind as GameKind,
      startsAt: p.starts_at,
      venue: p.venue,
      payer: p.payer,
      amountCents: p.amount_cents,
      status: p.status as ShareStatus,
    })),
}
