import type { Position } from '@/lib/positions'
import type { GameKind } from './games'
import type { ShareStatus } from './money'
import type { Side } from './sides'

// "Encontrar jogador": what the screens read and do, for the team that's short of people and for the
// player who gets invited. As before, two sources implement it: the real database (livePlayers.ts) and
// the demo (demo.ts).

export interface Point {
  lat: number
  lon: number
}

/** The search never says how far someone lives, only which of these three they fall in. */
export const BANDS = [2, 5, 10] as const
export type Band = (typeof BANDS)[number]

/** "Aberto para jogo": only this person ever sees it. */
export interface MatchSettingsVM {
  /** What they called it, such as "Alvalade, Lisboa". */
  area: string
  /** About 1 km around where they said. Null in the demo until they pick one on the map. */
  point: Point | null
  open: boolean
  /** They've said they're 18 or older. */
  adult: boolean
  maxKm: Band
  /** 0 = Monday. */
  days: number[]
}

export interface MatchSettingsInput {
  open: boolean
  maxKm: Band
  days: number[]
  /** They've just said so. Asked once. */
  adult: boolean
}

export interface FoundPlayerVM {
  id: string
  name: string
  initials: string
  position: Position | null
  /** Games played with any team in the app. */
  games: number
  upToKm: Band
}

/** left: accepted and then dropped out. removed: taken off the list by the team. full: the game got enough players first. */
export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'left' | 'removed' | 'full'

/** A player from outside, as the team that invited them sees it. */
export interface InvitedPlayerVM {
  id: string
  name: string
  initials: string
  position: Position | null
  status: InviteStatus
}

/** A game another team invited me to: everything I can see about it. */
export interface MyInviteVM {
  gameId: string
  status: InviteStatus
  team: string
  /** Null once they've deleted their account. */
  invitedBy: string | null
  kind: GameKind
  startsAt: string
  endsAt: string
  cancelled: boolean
  /** The side I play on, once I've accepted and the captain made them. Never who else is there. Missing in copies saved on the device before M7. */
  side?: Side | null
  /** Null once the game is full or the team took me off the list. */
  details: { venue: { name: string; address: string; pin: Point | null }; eachCents: number; going: number; minPlayers: number } | null
}

/** My part of the pitch in a game where I was found. Nothing about anyone else's. */
export interface GuestPaymentVM {
  id: string
  gameId: string
  team: string
  kind: GameKind
  startsAt: string
  venue: string
  payer: string
  amountCents: number
  status: ShareStatus
}

export interface PlayersApi {
  /** Null before choosing an area. */
  getSettings(): Promise<MatchSettingsVM | null>
  saveArea(area: string, point: Point): Promise<void>
  saveSettings(input: MatchSettingsInput): Promise<void>
  /** Forgets where they live, and closes them to invites. */
  forgetArea(): Promise<void>
  markPitch(venueId: string, point: Point): Promise<void>
  /** Everyone up to 10 km, the nearest band first. */
  find(gameId: string): Promise<FoundPlayerVM[]>
  /** Returns how many were invited: someone may have closed or found another game meanwhile. */
  invite(gameId: string, playerIds: string[]): Promise<number>
  /** Coming games, and the ones I played in the last month. */
  getMyInvites(): Promise<MyInviteVM[]>
  answer(gameId: string, accept: boolean): Promise<void>
  getMyPayments(): Promise<GuestPaymentVM[]>
}

/** An area is only ever this precise: two decimals are about 1 km. Done before it leaves the device. */
export const roundArea = ({ lat, lon }: Point): Point => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 })

export const isOver = (invite: Pick<MyInviteVM, 'endsAt'>, now = Date.now()) => new Date(invite.endsAt).getTime() <= now
const hasStarted = (invite: Pick<MyInviteVM, 'startsAt'>, now: number) => new Date(invite.startsAt).getTime() <= now

/**
 * What can still be done about an invite. The same rules as the database, so the screen only offers what will work.
 * A "no" can become a "yes" while there's room.
 */
export function inviteChoices({ status, details, cancelled, startsAt }: MyInviteVM, now = Date.now()): { accept: boolean; decline: boolean; leave: boolean; started: boolean } {
  const started = hasStarted({ startsAt }, now)
  const open = !started
  const room = open && !cancelled && !!details && details.going < details.minPlayers
  return {
    accept: room && (status === 'pending' || status === 'declined' || status === 'left'),
    decline: open && status === 'pending',
    leave: open && status === 'accepted',
    started,
  }
}

/** For Início: what's waiting for my answer, and the games I said yes to. */
export const currentInvites = (invites: MyInviteVM[], now = Date.now()) =>
  invites.filter((i) => !isOver(i, now) && (i.status === 'accepted' || (i.status === 'pending' && !i.cancelled && !hasStarted(i, now))))
