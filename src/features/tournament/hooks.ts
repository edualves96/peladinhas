import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getExternalTournaments, getHelperInvite, getMyTournament, getMyTournaments, getTournamentInvite, getTournamentList, getTournamentPage } from '@/data/liveTournaments'
import { useUserKey, withoutRefused } from '@/data/queries'
import { hasBegun, isPlayed, type TournamentVM } from '@/data/tournaments'
import { queryClient } from '@/lib/queryClient'

const DAY = 86_400_000

/** While something can happen: published, not over, and with matches today, late or being played. */
const isOn = ({ state, matches }: TournamentVM, now = Date.now()) => state === 'live' && matches.some((m) => !isPlayed(m) && (hasBegun(m) || Date.parse(m.startsAt) < now + DAY))

/** Codes this page asked for since the app opened. The copy kept on the device may come from an older version of the app. */
const fresh = new Set<string>()

/**
 * The public page. On match days it asks every 30 seconds, only while it's on screen, and what comes back is almost
 * nothing unless something changed.
 */
export function useTournamentPage(code: string) {
  const queryKey = ['tournament', code]
  return withoutRefused(
    useQuery({
      queryKey,
      retry: false,
      queryFn: async () => {
        const last = fresh.has(code) ? queryClient.getQueryData<TournamentVM>(queryKey) : undefined
        const page = await getTournamentPage(code, last?.revision)
        fresh.add(code)
        return page === 'same' ? last! : page
      },
      refetchInterval: ({ state }) => (state.data && isOn(state.data) ? 30_000 : false),
    }),
  )
}

export const useTournamentInvite = (code: string) => withoutRefused(useQuery({ queryKey: ['tournament-invite', code], retry: false, queryFn: () => getTournamentInvite(code) }))

export const useMyTournaments = () => {
  const key = useUserKey()
  return useQuery({ queryKey: [...key, 'tournaments'], retry: false, queryFn: getMyTournaments })
}

/** The ones played outside 5aside. */
export function useExternalTournaments() {
  const key = useUserKey()
  return withoutRefused(useQuery({ queryKey: [...key, 'external-tournaments'], queryFn: getExternalTournaments }))
}

/** Everyone's list. While there's a tournament on, it asks again every minute, only while it's on screen. */
export const useTournamentList = () => {
  const key = useUserKey()
  return useQuery({ queryKey: [...key, 'tournament-list'], retry: false, refetchInterval: ({ state }) => (state.data?.some((x) => x.phase === 'now') ? 60_000 : false), queryFn: getTournamentList })
}

/** A helper's link. Only for someone logged in. */
export const useHelperInvite = (code: string) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ queryKey: [...key, 'helper-invite', code], retry: false, queryFn: () => getHelperInvite(code) }))
}

/** One that I organise, or help with. */
export const useMyTournament = (id: string) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ queryKey: [...key, 'tournament', id], retry: false, refetchInterval: ({ state }) => (state.data && isOn(state.data) ? 30_000 : 60_000), queryFn: () => getMyTournament(id) }))
}

/** Changes something in a tournament, then refreshes everything on screen. */
export function useTournamentAction<TArgs, TResult>(run: (args: TArgs) => Promise<TResult>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: ['app'] }), client.invalidateQueries({ queryKey: ['tournament'] }), client.invalidateQueries({ queryKey: ['tournament-invite'] })]),
  })
}
