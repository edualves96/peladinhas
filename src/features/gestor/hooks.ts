import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getLog, getManagedTeam, getManagedTeams, getManagedTournament, getManagedTournaments, getManagers, getStats } from '@/data/liveManagers'
import { useUserKey, withoutRefused } from '@/data/queries'
import { RefusedError } from '@/data/teams'

/** Other people's emails are in here, so nothing stays on the device. That's also why it needs a connection. */
function useGestorQuery<T>(name: string[], queryFn: () => Promise<T>) {
  const key = useUserKey()
  return withoutRefused(useQuery({ queryKey: [...key, 'gestor', ...name], queryFn, retry: false, meta: { saved: false } }))
}

export const useStats = () => useGestorQuery(['stats'], getStats)
export const useManagedTeams = () => useGestorQuery(['teams'], getManagedTeams)
export const useManagedTeam = (teamId: string) => useGestorQuery(['team', teamId], () => getManagedTeam(teamId))
export const useManagedTournaments = () => useGestorQuery(['tournaments'], getManagedTournaments)
export const useManagedTournament = (id: string) => useGestorQuery(['tournament', id], () => getManagedTournament(id))
export const useLog = () => useGestorQuery(['log'], getLog)
export const useManagers = () => useGestorQuery(['managers'], getManagers)

/** What a form tells its page: that it's done, or that it was refused. */
export interface Outcome {
  text?: string
  error?: Error
}

/**
 * A refusal is shown by the page, not by the form: usually someone else changed the same team meanwhile, so the page
 * refreshes and the form starts again, without its message. Anything else, such as no connection, stays in the form.
 */
export const refused = (error: Error | null) => error instanceof RefusedError

/** Changes something, then refreshes everything: it may be my own team. */
export function useGestorAction<TArgs, TResult>(run: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: run, onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }) })
}
