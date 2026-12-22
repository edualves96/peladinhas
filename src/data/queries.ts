import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { getDemoApi, type DemoApi } from '@/demo/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { IS_DEMO } from '@/lib/demoMode'
import { clearCache } from '@/lib/queryClient'
import { setCurrentTeam, useCurrentTeamId } from './currentTeam'
import { demoTeams } from './demo'
import { liveTeams } from './live'
import { RefusedError, type TeamsApi, type TeamVM } from './teams'

// Data for the screens beyond login. Teams (M1) come from the real database, or from the demo in
// the demo build. Games, polls, money and the rest still exist only in the demo: as each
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
