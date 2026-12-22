import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { getDemoApi, type DemoApi } from '@/demo/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { clearCache } from '@/lib/queryClient'

// Data for the screens beyond M0 (team, games, polls, money, find a player, balance).
// Today they read the demo store in this browser. As each milestone lands, its hook's
// queryFn moves to Supabase and the screen stays as it is.

const api = (): DemoApi => getDemoApi()

// The demo data is local and cheap to read, so always read it fresh (no 30 s cache like the real app).
// A refusal (no team, not allowed) won't change by asking again, so don't retry either.
const fresh = { staleTime: 0, retry: false } as const

function useUserKey() {
  const { session } = useAuth()
  return ['app', session?.user.id ?? 'anon'] as const
}

/** Refreshes every screen when the demo data changes (votes, invites being "accepted", …). */
export function useDemoLiveData() {
  const queryClient = useQueryClient()
  useEffect(() => api().subscribe(() => void queryClient.invalidateQueries({ queryKey: ['app'] })), [queryClient])
}

export const useHome = () => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'home'], queryFn: () => api().getHome() })
}
export const useEventDetail = (eventId: string) => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'event', eventId], queryFn: () => api().getEvent(eventId) })
}
export const useFindPlayers = (eventId: string, radiusKm: number) => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'find', eventId, radiusKm], queryFn: () => api().getFindPlayers(eventId, radiusKm) })
}
export const useBalance = (eventId: string, seed: number) => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'balance', eventId, seed], queryFn: () => api().getBalance(eventId, seed) })
}
export const useTeamData = () => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'team'], queryFn: () => api().getTeam() })
}
export const useInvite = (code: string) => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'invite', code], queryFn: () => api().getInvite(code) })
}
export const usePoll = (pollId: string) => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'poll', pollId], queryFn: () => api().getPoll(pollId) })
}
export const useMoney = () => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'money'], queryFn: () => api().getMoney() })
}
export const useProfileExtras = () => {
  const key = useUserKey()
  return useQuery({ ...fresh, queryKey: [...key, 'profile-extras'], queryFn: () => api().getProfileExtras() })
}

/** Runs one change, then refreshes every screen's data. */
export function useAction<TArgs extends unknown[], TResult>(run: (api: DemoApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(api(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/**
 * Back to how the demo started: the sample team, signed in as Jogador Demo. Then the app opens
 * again at Início (a screen like a newly created poll no longer exists after the reset).
 */
export async function resetDemo() {
  api().reset()
  await clearCache()
  window.location.assign(import.meta.env.BASE_URL)
}

/** Asks first, then resets. */
export function confirmAndResetDemo(question: string) {
  if (window.confirm(question)) void resetDemo()
}
