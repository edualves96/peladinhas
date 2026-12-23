import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { getDemoApi, type DemoApi } from '@/demo/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { IS_DEMO } from '@/lib/demoMode'
import { clearCache, queryClient } from '@/lib/queryClient'
import { setCurrentTeam, useCurrentTeamId } from './currentTeam'
import { demoGames, demoTeams } from './demo'
import { withMyAnswer, type Answer, type GameDetailVM, type GamesApi, type GamesVM, type GameVM, type RsvpStatus } from './games'
import { liveTeams } from './live'
import { liveGames } from './liveGames'
import { getAlerts, markAlertsRead, remindGame } from './notifications'
import { createOutbox, deviceStorage, type PendingVote } from './outbox'
import { RefusedError, type TeamsApi, type TeamVM } from './teams'

// Data for the screens beyond login. Teams (M1) and games (M2) come from the real database, or from
// the demo in the demo build. Polls, money and the rest still exist only in the demo: as each
// milestone lands, its hooks move up to the first part.

function useUserKey() {
  const { session } = useAuth()
  return ['app', session?.user.id ?? 'anon'] as const
}

/**
 * The demo is local, so always read it fresh. No retries here: a refusal won't change by asking
 * again, and the Supabase client already retries reads when the connection drops.
 */
const options = IS_DEMO ? ({ staleTime: 0, retry: false } as const) : ({ retry: false } as const)

/**
 * The query's data, unless the latest answer was a refusal. Without this, someone who left a team
 * (or was removed) would go on seeing it from this device's saved copy.
 */
function withoutRefused<T extends { data: unknown; error: Error | null }>(query: T): T {
  return query.error instanceof RefusedError ? { ...query, data: undefined } : query
}

// ---------- teams: real and demo ----------

const teams = (): TeamsApi => (IS_DEMO ? demoTeams() : liveTeams)

export const useMyTeams = () => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'my-teams'], queryFn: () => teams().getMyTeams() })
}

/** The team on screen: the one chosen on this device, or the first. */
export const useTeamData = () => {
  const key = useUserKey()
  const current = useCurrentTeamId(key[1])
  return withoutRefused(useQuery({ ...options, queryKey: [...key, 'team', current], queryFn: () => teams().getTeam(current) }))
}

export const useInvite = (code: string) => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'invite', code], queryFn: () => teams().getInvite(code) })
}

/** Chooses which team the app shows. */
export function useSwitchTeam() {
  const userId = useUserKey()[1]
  return (teamId: string) => setCurrentTeam(userId, teamId)
}

/** Runs one change to a team, then refreshes what's on screen. */
export function useTeamAction<TArgs extends unknown[], TResult>(run: (api: TeamsApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(teams(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/** The captain's score. Shown at once, so tapping + three times quickly counts three times. */
export function useSetRating(teamId: string) {
  const queryClient = useQueryClient()
  const key = useUserKey()
  return useMutation({
    // One after the other, so the last tap is also the last one saved.
    scope: { id: `rating-${teamId}` },
    mutationFn: ({ memberId, score }: { memberId: string; score: number }) => teams().setRating(teamId, memberId, score),
    onMutate: async ({ memberId, score }) => {
      await queryClient.cancelQueries({ queryKey: [...key, 'team'] })
      queryClient.setQueriesData<TeamVM>({ queryKey: [...key, 'team'] }, (old) =>
        old?.team.id === teamId ? { ...old, members: old.members.map((m) => (m.id === memberId ? { ...m, score } : m)) } : old,
      )
    },
    onSettled: () => {
      if (queryClient.isMutating() === 1) void queryClient.invalidateQueries({ queryKey: ['app'] })
    },
  })
}

// ---------- games: real and demo ----------

const games = (): GamesApi => (IS_DEMO ? demoGames() : liveGames)

/** Other people's answers show up by themselves while the screen is open. */
const live = { ...options, refetchInterval: IS_DEMO ? (false as const) : 60_000 }

/** Coming games of the team on screen, with my unsent answers already in place. */
export const useGames = () => {
  const key = useUserKey()
  const userId = key[1]
  const current = useCurrentTeamId(userId)
  const pending = usePendingVotes()
  const query = withoutRefused(
    useQuery({
      ...live,
      queryKey: [...key, 'games', current],
      queryFn: async () => {
        const data = await games().getGames(current)
        // Each game is also saved on its own, so any of them opens without signal, even one never opened before.
        for (const game of data.games) queryClient.setQueryData<GameDetailVM>([...key, 'game', game.id], { team: data.team, role: data.role, game })
        return data
      },
    }),
  )
  const data = useMemo(() => query.data && { ...query.data, games: query.data.games.map((g) => withPending(g, pending, userId)) }, [query.data, pending, userId])
  return { ...query, data }
}

export const useGame = (gameId: string) => {
  const key = useUserKey()
  const userId = key[1]
  const pending = usePendingVotes()
  const query = withoutRefused(useQuery({ ...live, queryKey: [...key, 'game', gameId], queryFn: () => games().getGame(gameId) }))
  const data = useMemo(() => query.data && { ...query.data, game: withPending(query.data.game, pending, userId) }, [query.data, pending, userId])
  return { ...query, data }
}

/** Runs one change to a game (not an answer, see useRsvp), then refreshes what's on screen. */
export function useGameAction<TArgs extends unknown[], TResult>(run: (api: GamesApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(games(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- alerts: real only ----------

/** The bell. */
export const useAlerts = () => {
  const key = useUserKey()
  return useQuery({ ...live, enabled: !IS_DEMO, queryKey: [...key, 'alerts'], queryFn: getAlerts })
}

/** Marks what's on screen as read: alerts about one game, or all of them. Without signal it waits for the next time. */
export function useReadAlerts(gameId: string | null) {
  const queryClient = useQueryClient()
  const alerts = useAlerts()
  const unread = alerts.data?.some((a) => a.unread && (gameId === null || a.eventId === gameId)) ?? false
  const { mutate } = useMutation({
    mutationFn: async () => void (!IS_DEMO && (await markAlertsRead(gameId))),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['app'], predicate: (q) => q.queryKey[2] === 'alerts' }),
  })
  useEffect(() => {
    if (unread) mutate()
  }, [unread, mutate])
}

/** "Lembrar", for the captain and admin. */
export function useRemind(gameId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => remindGame(gameId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- my answers: saved on the device first, sent when there's signal ----------

const outbox = createOutbox({
  storage: deviceStorage(),
  online: () => IS_DEMO || navigator.onLine,
  send: (vote) => games().setRsvp(vote.gameId, vote.status, vote.tappedAt),
  onSent: async (vote, answer) => {
    const key = ['app', vote.userId]
    // Anything loading right now may have been read before this answer arrived.
    await queryClient.cancelQueries({ queryKey: key })
    const put = (game: GameVM): GameVM => (game.id === vote.gameId ? withMyAnswer(game, answer) : game)
    queryClient.setQueriesData<GamesVM>({ queryKey: [...key, 'games'] }, (old) => old && { ...old, games: old.games.map(put) })
    queryClient.setQueriesData<GameDetailVM>({ queryKey: [...key, 'game'] }, (old) => old && { ...old, game: put(old.game) })
    void queryClient.invalidateQueries({ queryKey: key })
  },
})

const usePendingVotes = () => useSyncExternalStore(outbox.subscribe, outbox.pending)

function withPending(game: GameVM, pending: ReadonlyMap<string, PendingVote>, userId: string): GameVM {
  const vote = pending.get(`${userId}:${game.id}`)
  if (!vote) return game
  const answer: Answer = { status: vote.status, late: vote.tappedAt > new Date(game.deadline).getTime() }
  return withMyAnswer(game, answer)
}

/** My answer to one game: give it, whether it's still waiting for signal, and why it was refused if it was. */
export function useRsvp(gameId: string) {
  const userId = useUserKey()[1]
  const vote = usePendingVotes().get(`${userId}:${gameId}`)
  const refusal = useSyncExternalStore(outbox.subscribe, () => outbox.refusal(userId, gameId))
  return {
    answer: (status: RsvpStatus | null) => void outbox.add({ userId, gameId, status, tappedAt: Date.now() }),
    waiting: vote?.waiting ?? false,
    refusal,
  }
}

/** Sends unsent answers when the app opens, comes back to the front, gets signal or renews the login. */
export function useSendAnswers(userId: string, accessToken: string) {
  useEffect(() => {
    void outbox.start(userId)
    const send = () => void (document.visibilityState === 'visible' && outbox.flush())
    window.addEventListener('online', send)
    document.addEventListener('visibilitychange', send)
    return () => {
      window.removeEventListener('online', send)
      document.removeEventListener('visibilitychange', send)
      outbox.stop()
    }
  }, [userId])
  useEffect(() => void outbox.flush(), [accessToken])
}

/** For logging out: whether some answers would be lost, and forgetting them. */
export function useUnsentAnswers() {
  const userId = useUserKey()[1]
  const pending = usePendingVotes()
  return { any: [...pending.values()].some((v) => v.userId === userId), forget: () => outbox.clear(userId) }
}

// ---------- the rest: demo only, for now ----------

const demo = (): DemoApi => getDemoApi()

/** Refreshes every screen when the demo data changes (votes, invites being "accepted", …). */
export function useDemoLiveData() {
  const queryClient = useQueryClient()
  useEffect(() => demo().subscribe(() => void queryClient.invalidateQueries({ queryKey: ['app'] })), [queryClient])
}

export const useHome = () => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'home'], queryFn: () => demo().getHome() })
}
export const useEventDetail = (eventId: string) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...options, queryKey: [...key, 'event', eventId], queryFn: () => demo().getEvent(eventId) }))
}
export const useFindPlayers = (eventId: string, radiusKm: number) => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'find', eventId, radiusKm], queryFn: () => demo().getFindPlayers(eventId, radiusKm) })
}
export const useBalance = (eventId: string, seed: number) => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'balance', eventId, seed], queryFn: () => demo().getBalance(eventId, seed) })
}
export const usePoll = (pollId: string) => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'poll', pollId], queryFn: () => demo().getPoll(pollId) })
}
export const useMoney = () => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'money'], queryFn: () => demo().getMoney() })
}
export const useProfileExtras = () => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'profile-extras'], queryFn: () => demo().getProfileExtras() })
}

/** Runs one change in the demo, then refreshes every screen's data. */
export function useAction<TArgs extends unknown[], TResult>(run: (api: DemoApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(demo(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/**
 * Back to how the demo started: the sample team, signed in as Jogador Demo. Then the app opens
 * again at Início (a screen like a newly created poll no longer exists after the reset).
 */
export async function resetDemo() {
  demo().reset()
  await clearCache()
  window.location.assign(import.meta.env.BASE_URL)
}

/** Asks first, then resets. */
export function confirmAndResetDemo(question: string) {
  if (window.confirm(question)) void resetDemo()
}
