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

/** The players in even teams, in no particular order. Teams differ by one player at most. */
function split(players: BalancePlayer[], count: number, rand: () => number): BalancePlayer[][] {
  // Jitter below 1 point: equal and near-equal scores come out in a different order per seed.
  const order = players
    .map((p) => ({ p, sortKey: p.score + rand() * 0.9 }))
    .sort((a, b) => b.sortKey - a.sortKey)
    .map((x) => x.p)

  const teams = Array.from({ length: count }, (): BalancePlayer[] => [])
  const smallest = Math.floor(players.length / count)
  const extra = players.length % count
  const total = (team: BalancePlayer[]) => team.reduce((sum, p) => sum + p.score, 0)
  const hasRoom = (team: BalancePlayer[]) => team.length < smallest || (team.length === smallest && teams.filter((x) => x.length > smallest).length < extra)

  // Goalkeepers first, one to each team before anyone else is placed.
  order
    .filter((p) => p.isGoalkeeper)
    .forEach((p, i) => {
      const from = i % count
      ;[...teams.slice(from), ...teams.slice(0, from)].find(hasRoom)!.push(p)
    })
  // Then everyone else, each to the team with the lowest total.
  for (const p of order.filter((x) => !x.isGoalkeeper)) {
    teams.filter(hasRoom).reduce((lowest, team) => (total(team) < total(lowest) ? team : lowest)).push(p)
  }

  // Swap rounds: like for like (keeper for keeper, outfield for outfield) when it narrows the gap.
  // The gap is between the teams' average scores, which is what's on the pitch when one team
  // has an extra player rotating in (11 players: 6 against 5).
  const gapBetween = (sums: number[]) => {
    const averages = sums.map((sum, i) => sum / Math.max(1, teams[i]!.length))
    return Math.max(...averages) - Math.min(...averages)
  }
  for (let round = 0; round < 8 * (count - 1); round++) {
    const sums = teams.map(total)
    let best: (() => void) | null = null
    let bestGap = gapBetween(sums)
    teams.forEach((a, m) =>
      teams.slice(m + 1).forEach((b, k) => {
        const n = m + 1 + k
        a.forEach((x, i) =>
          b.forEach((y, j) => {
            if (x.isGoalkeeper !== y.isGoalkeeper) return
            const gap = gapBetween(sums.map((sum, t) => (t === m ? sum - x.score + y.score : t === n ? sum - y.score + x.score : sum)))
            if (gap >= bestGap - 1e-9) return
            bestGap = gap
            best = () => {
              a[i] = y
              b[j] = x
            }
          }),
        )
      }),
    )
    if (!best) break
    ;(best as () => void)()
  }
  return teams
}

export function balanceSides(players: BalancePlayer[], seed = 0): Sides {
  const rand = random(seed + 1)
  const [a, b] = split(players, 2, rand)
  // Which of the two wears the bibs is a coin toss. Otherwise the best player always would, and everyone could tell.
  const [first, second] = rand() < 0.5 ? SIDES : [SIDES[1], SIDES[0]]
  return Object.fromEntries([...a!.map((p) => [p.id, first]), ...b!.map((p) => [p.id, second])])
}

/** Any number of teams, for the free draw on the site (site/draw.ts). The order says nothing about who's stronger. */
export function drawTeams(players: BalancePlayer[], count: number, seed: number): BalancePlayer[][] {
  const rand = random(seed)
  return split(players, count, rand)
    .map((team) => ({ team, order: rand() }))
    .sort((a, b) => a.order - b.order)
    .map((x) => x.team)
}

/** A starting point of its own for each game. */
export const seedOf = (gameId: string) => [...gameId].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7)

/** Who plays with the first player, whichever side has the bibs. */
const together = (players: BalancePlayer[], sides: Sides) => players.filter((p) => sides[p.id] === sides[players[0]!.id]).map((p) => p.id).join()

/** "Baralhar": the next fair split that isn't the one on screen, if there is another. */
export function shuffleSides(players: BalancePlayer[], seed: number, current: Sides): { sides: Sides; seed: number } {
  for (let next = seed + 1; next <= seed + 30; next++) {
    const sides = balanceSides(players, next)
    if (together(players, sides) !== together(players, current)) return { sides, seed: next }
  }
  return { sides: balanceSides(players, seed + 1), seed: seed + 1 }
}
