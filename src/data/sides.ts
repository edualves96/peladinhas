import type { Position } from '@/lib/positions'
import type { GameVM } from './games'

// The two sides of a game, "Coletes" and "Sem coletes": who is on which, and what changed since the
// captain confirmed them. The game says who's going; this only adds where they play.

export const SIDES = ['bibs', 'no_bibs'] as const
export type Side = (typeof SIDES)[number]
export const otherSide = (side: Side): Side => (side === 'bibs' ? 'no_bibs' : 'bibs')

/** Who plays where, by the person's id, or the guest's for a friend someone brought. */
export type Sides = Record<string, Side>

/** One person's side, as the captain confirmed it. They keep it even if they drop out. */
export interface ConfirmedSideVM {
  /** Null for a friend who was taken off the list. */
  id: string | null
  /** Only for a friend someone brought. */
  guestName: string | null
  side: Side
}

export interface SidePlayer {
  id: string
  /** Empty for someone who has left the team. */
  name: string
  position: Position | null
  isMe: boolean
  isCaptain: boolean
  isGuest: boolean
}

/** With the captain's score, for whoever makes the sides. */
export interface RatedPlayer extends SidePlayer {
  /** Null: none yet, so they count as the average of the team. */
  rating: number | null
  score: number
  isGoalkeeper: boolean
}

type Going = Pick<GameVM, 'players' | 'guests' | 'invites' | 'sides'>

/** The ids on one side, among whoever is going. */
export const idsOn = (game: Going, sides: Sides, side: Side) => peopleGoing(game).filter((p) => sides[p.id] === side).map((p) => p.id)

/** The game with the sides just confirmed. */
export function withSides(game: GameVM, sides: Sides): GameVM {
  const friends = new Map(game.guests.filter((g) => !g.playerId).map((g) => [g.id, g.name]))
  return { ...game, sides: SIDES.flatMap((side) => idsOn(game, sides, side).map((id) => ({ id, guestName: friends.get(id) ?? null, side }))) }
}

/** Everyone who said "Vou" and every guest, by name: any other order could give the scores away. */
export function peopleGoing(game: Going): SidePlayer[] {
  const positionOf = new Map(game.invites?.map((i) => [i.id, i.position]))
  return [
    ...game.players.filter((p) => p.status === 'going').map(({ id, name, position, isMe, isCaptain }) => ({ id, name, position, isMe, isCaptain, isGuest: false })),
    ...game.guests.map((g) => ({ id: g.playerId ?? g.id, name: g.name, position: positionOf.get(g.playerId ?? '') ?? null, isMe: false, isCaptain: false, isGuest: true })),
  ].sort((a, b) => a.name.localeCompare(b.name, 'pt'))
}

/** The confirmed sides. Null when there are none, or in a copy saved on the device before M7. */
export const confirmedSides = (game: Going): Sides | null => (game.sides?.length ? Object.fromEntries(game.sides.flatMap((s) => (s.id ? [[s.id, s.side]] : []))) : null)

/** How the confirmed sides stand now: who's on each, who came later and has none, and who isn't going any more. */
export function sidesNow(game: Going) {
  const sides = confirmedSides(game)
  if (!sides) return null
  const people = peopleGoing(game)
  const here = new Set(people.map((p) => p.id))
  const me = people.find((p) => p.isMe)
  const nameOf = (id: string | null) => game.players.find((p) => p.id === id)?.name ?? game.invites?.find((i) => i.id === id)?.name ?? ''
  return {
    bibs: people.filter((p) => sides[p.id] === 'bibs'),
    no_bibs: people.filter((p) => sides[p.id] === 'no_bibs'),
    none: people.filter((p) => !sides[p.id]),
    gone: game.sides!.filter((s) => !s.id || !here.has(s.id)).map((s) => s.guestName ?? nameOf(s.id)),
    /** Null: I'm going, but have no side yet. Undefined: I'm not going. */
    mine: me && (sides[me.id] ?? null),
  }
}

/** In the middle of 1 to 10, for a team where nobody has a score yet. */
const MIDDLE = 5.5

export function rate(people: SidePlayer[], ratings: Record<string, number>): RatedPlayer[] {
  const all = Object.values(ratings)
  const average = all.length > 0 ? all.reduce((sum, n) => sum + n, 0) / all.length : MIDDLE
  return people.map((p) => ({ ...p, rating: ratings[p.id] ?? null, score: ratings[p.id] ?? average, isGoalkeeper: p.position === 'gk' }))
}

/** A side's average score. 0 when it's empty. */
export function levelOf(players: RatedPlayer[], sides: Sides, side: Side): number {
  const scores = players.filter((p) => sides[p.id] === side).map((p) => p.score)
  return scores.length > 0 ? scores.reduce((sum, n) => sum + n, 0) / scores.length : 0
}

/** The other side, or for someone without one, the side with fewer people. */
export function moved(players: SidePlayer[], sides: Sides, id: string): Sides {
  const count = (side: Side) => players.filter((p) => sides[p.id] === side).length
  const current = sides[id]
  return { ...sides, [id]: current ? otherSide(current) : count('bibs') <= count('no_bibs') ? 'bibs' : 'no_bibs' }
}
