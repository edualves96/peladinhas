import { SIDES, type Sides } from './sides'

// Balance sides, as described in docs/ARCHITECTURE.md ("Balance sides (M7)"):
// goalkeepers are split first, then players go from the highest score to the lowest, each to
// the side with the lower total, and a few rounds of swaps shrink the difference in average level.
// "Baralhar" reruns it with a different seed, which breaks near-ties differently. It runs on the
// captain's phone: only they and the admin can read the scores.

export interface BalancePlayer {
  id: string
  score: number
  isGoalkeeper: boolean
}

/** Small seeded random generator (mulberry32), so a given seed always gives the same sides. */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function balanceSides(players: BalancePlayer[], seed = 0): Sides {
  const rand = random(seed + 1)
  // Jitter below 1 point: equal and near-equal scores come out in a different order per seed.
  const order = players
    .map((p) => ({ p, sortKey: p.score + rand() * 0.9 }))
    .sort((a, b) => b.sortKey - a.sortKey)
    .map((x) => x.p)

  const half = Math.ceil(players.length / 2)
  const a: BalancePlayer[] = []
  const b: BalancePlayer[] = []
  const total = (side: BalancePlayer[]) => side.reduce((sum, p) => sum + p.score, 0)
  /** The side to fill: the preferred one, unless it already has its half. */
  const pick = (preferA: boolean) => {
    const first = preferA ? a : b
    return first.length < half ? first : preferA ? b : a
  }

  // Goalkeepers first, alternating, so each side gets one before anyone else is placed.
  order.filter((p) => p.isGoalkeeper).forEach((p, i) => pick(i % 2 === 0).push(p))
  // Then everyone else, each to the side with the lower total.
  for (const p of order.filter((x) => !x.isGoalkeeper)) pick(total(a) <= total(b)).push(p)

  // Swap rounds: like for like (keeper for keeper, outfield for outfield) when it narrows the gap.
  // The gap is between the sides' average scores, which is what's on the pitch when one side
  // has an extra player rotating in (11 players: 6 against 5).
  const avgGap = (sumA: number, sumB: number) => Math.abs(sumA / Math.max(1, a.length) - sumB / Math.max(1, b.length))
  for (let round = 0; round < 8; round++) {
    const sumA = total(a)
    const sumB = total(b)
    let bestI = -1
    let bestJ = -1
    let bestGap = avgGap(sumA, sumB)
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < b.length; j++) {
        const x = a[i]!
        const y = b[j]!
        if (x.isGoalkeeper !== y.isGoalkeeper) continue
        const gap = avgGap(sumA - x.score + y.score, sumB - y.score + x.score)
        if (gap < bestGap - 1e-9) {
          bestGap = gap
          bestI = i
          bestJ = j
        }
      }
    }
    if (bestI < 0) break
    const x = a[bestI]!
    a[bestI] = b[bestJ]!
    b[bestJ] = x
  }

  // Which of the two wears the bibs is a coin toss. Otherwise the best player always would, and everyone could tell.
  const [first, second] = rand() < 0.5 ? SIDES : [SIDES[1], SIDES[0]]
  return Object.fromEntries([...a.map((p) => [p.id, first]), ...b.map((p) => [p.id, second])])
}

/** A starting point of its own for each game. */
export const seedOf = (gameId: string) => [...gameId].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7)

/** Who plays with the first player, whichever side has the bibs. */
const split = (players: BalancePlayer[], sides: Sides) => players.filter((p) => sides[p.id] === sides[players[0]!.id]).map((p) => p.id).join()

/** "Baralhar": the next fair split that isn't the one on screen, if there is another. */
export function shuffleSides(players: BalancePlayer[], seed: number, current: Sides): { sides: Sides; seed: number } {
  for (let next = seed + 1; next <= seed + 30; next++) {
    const sides = balanceSides(players, next)
    if (split(players, sides) !== split(players, current)) return { sides, seed: next }
  }
  return { sides: balanceSides(players, seed + 1), seed: seed + 1 }
}
