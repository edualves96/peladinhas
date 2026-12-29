import type { Position } from '@/lib/positions'
import type { MatchVM } from './matches'
import type { InvitedPlayerVM, Point } from './players'
import type { ConfirmedSideVM } from './sides'
import type { Role } from './teams'
import type { TournamentDayVM } from './tournamentDays'

// What the game screens read and do. As with teams, two sources implement it: the real
// database (liveGames.ts) and the demo (demo.ts).

export type RsvpStatus = 'going' | 'maybe' | 'not_going'
export type GameKind = 'game' | 'training'

export interface PlayerVM {
  id: string
  /** Empty for someone who has left the team: their name is no longer ours to show. */
  name: string
  initials: string
  position: Position | null
  isMe: boolean
  isCaptain: boolean
  /** Null: hasn't answered, or took the answer back. */
  status: RsvpStatus | null
  late: boolean
}

export interface GuestVM {
  id: string
  name: string
  initials: string
  /** Who brought them. Null when it isn't a teammate we can name. */
  addedBy: { id: string; name: string; isMe: boolean } | null
  /** Set for a player found with "Encontrar jogador": they pay their own part. Missing in copies saved before M6. */
  playerId?: string | null
  canRemove: boolean
}

export interface GameVM {
  id: string
  kind: GameKind
  startsAt: string
  endsAt: string
  /** After this, answers still count but are marked as late. */
  deadline: string
  deadlineHours: number
  /** Part of a weekly series that is still going. */
  repeats: boolean
  cancelled: boolean
  /** When "Lembrar" was last used. Missing in the demo, and in copies saved on the device before M3. */
  remindedAt?: string | null
  venue: {
    name: string
    address: string
    /** Missing in copies saved on the device before M6. */
    id?: string
    /** Where it is, once the captain or the admin marks it on the map. */
    pin?: Point | null
  }
  costCents: number
  minPlayers: number
  /** What was paid for it, once someone writes it down. Missing in copies saved on the device before M5. */
  paymentId?: string | null
  /** Everyone in the team, me first. */
  players: PlayerVM[]
  guests: GuestVM[]
  /** Players from outside invited to it. Missing in copies saved on the device before M6. */
  invites?: InvitedPlayerVM[]
  /** Who plays where, once the captain confirms it. Empty before that, and missing in copies saved on the device before M7. */
  sides?: ConfirmedSideVM[]
  /** Set when it's against another team. Missing in the demo, and in copies saved on the device before M10. */
  match?: MatchVM | null
  /** Set when it's a day of a tournament. Then the day, the time and the pitch are the organiser's. Missing in the demo, and in copies saved on the device before M15. */
  tournament?: TournamentDayVM | null
}

export interface GameDetailVM {
  team: { id: string; name: string }
  role: Role
  game: GameVM
}

export interface GamesVM {
  team: { id: string; name: string }
  role: Role
  /** From now on, soonest first. */
  games: GameVM[]
  /** Pitches used before, to pick from. */
  venues: { name: string; address: string }[]
}

/** A day and an hour in Portugal, as typed. The database turns them into a moment. */
export interface GameInput {
  /** "2026-12-24" */
  date: string
  /** "21:00" */
  time: string
  durationMinutes: number
  venue: string
  address: string
  minPlayers: number
  costCents: number
  deadlineHours: number
}

export interface Answer {
  status: RsvpStatus | null
  late: boolean
}

export interface GamesApi {
  /** Coming games of the chosen team, or of the first one when none is chosen. */
  getGames(teamId: string | null): Promise<GamesVM>
  /** Any game I can see, whichever team is on screen. */
  getGame(gameId: string): Promise<GameDetailVM>
  createGame(teamId: string, kind: GameKind, input: GameInput, weekly: boolean): Promise<string>
  /** "next" also changes the later games of a weekly series. */
  updateGame(gameId: string, input: GameInput, scope: 'one' | 'next'): Promise<void>
  setCancelled(gameId: string, cancelled: boolean): Promise<void>
  /** Keeps this game and deletes the later ones. */
  stopRepeating(gameId: string): Promise<void>
  /** `tappedAt` is by this device's clock. Returns the answer that counts now, which is another one if I answered later somewhere else. */
  setRsvp(gameId: string, status: RsvpStatus | null, tappedAt: number): Promise<Answer>
  addGuest(gameId: string, name: string): Promise<string>
  removeGuest(guestId: string): Promise<void>
  /** The captain's scores in a team, by person. Empty for anyone but the captain and the admin. */
  getRatings(teamId: string): Promise<Record<string, number>>
  /** Confirms who plays where, by the ids in peopleGoing(), and tells whoever doesn't know yet. */
  setSides(gameId: string, bibs: string[], noBibs: string[]): Promise<void>
}

/** Me first, then the captain, then by name. */
export const byMeCaptainName = (a: PlayerVM, b: PlayerVM) =>
  Number(b.isMe) - Number(a.isMe) || Number(b.isCaptain) - Number(a.isCaptain) || a.name.localeCompare(b.name, 'pt')

export function tally(game: GameVM) {
  const count = (status: RsvpStatus | null) => game.players.filter((p) => p.status === status).length
  const going = count('going') + game.guests.length
  return {
    going,
    maybe: count('maybe'),
    notGoing: count('not_going'),
    noAnswer: count(null),
    missing: Math.max(0, game.minPlayers - going),
    costEachCents: Math.round(game.costCents / game.minPlayers),
  }
}

export const myStatus = (game: GameVM): RsvpStatus | null => game.players.find((p) => p.isMe)?.status ?? null

export function withMyAnswer(game: GameVM, answer: Answer): GameVM {
  return { ...game, players: game.players.map((p) => (p.isMe ? { ...p, ...answer } : p)) }
}

/** My team closed the match: it wrote the result, or confirmed the other team's. */
const isClosed = ({ match }: GameVM) => !!match?.score && (match.score.mine || match.score.state === 'final')

/** open → late (still counts, marked) → started → over. Or cancelled. A match is over once it's closed, even before its time is up. */
export function answering(game: GameVM, now = Date.now()): 'open' | 'late' | 'started' | 'over' | 'cancelled' {
  if (game.cancelled) return 'cancelled'
  if (now >= new Date(game.endsAt).getTime() || isClosed(game)) return 'over'
  if (now >= new Date(game.startsAt).getTime()) return 'started'
  return now > new Date(game.deadline).getTime() ? 'late' : 'open'
}

const REMIND_EVERY = 12 * 60 * 60 * 1000

/** When "Lembrar" can be used again, for a game or a poll, or null if that's now. The database has the last word. */
export function nextReminder({ remindedAt }: { remindedAt?: string | null }, now = Date.now()): Date | null {
  const next = remindedAt ? new Date(new Date(remindedAt).getTime() + REMIND_EVERY) : null
  return next && next.getTime() > now ? next : null
}

/** Before the start, and not cancelled: answers, guests and changes are possible. */
export const isOpen = (game: GameVM) => ['open', 'late'].includes(answering(game))

/** Someone from outside can fill a place: a game, not a training, that hasn't started and is short of people. */
export const canFindPlayers = (game: GameVM) => game.kind === 'game' && isOpen(game) && tally(game).missing > 0

/** Opens the pitch in Google Maps, at the mark on the map if there is one: the app on a phone that has it, the website otherwise. */
export const mapUrl = ({ name, address, pin }: { name: string; address: string; pin?: Point | null }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin ? `${pin.lat},${pin.lon}` : [name, address].filter(Boolean).join(', '))}`
