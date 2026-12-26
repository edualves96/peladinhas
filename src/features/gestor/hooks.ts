import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getLog, getManagedTeam, getManagedTeams, getManagers, getStats } from '@/data/liveManagers'
import { useUserKey, withoutRefused } from '@/data/queries'

/** Other people's emails are in here, so nothing stays on the device. That's also why it needs a connection. */
function useGestorQuery<T>(name: string[], queryFn: () => Promise<T>) {
  const key = useUserKey()
  return withoutRefused(useQuery({ queryKey: [...key, 'gestor', ...name], queryFn, retry: false, meta: { saved: false } }))
}

export const useStats = () => useGestorQuery(['stats'], getStats)
export const useManagedTeams = () => useGestorQuery(['teams'], getManagedTeams)
export const useManagedTeam = (teamId: string) => useGestorQuery(['team', teamId], () => getManagedTeam(teamId))
export const useLog = () => useGestorQuery(['log'], getLog)
export const useManagers = () => useGestorQuery(['managers'], getManagers)

/** Changes something, then refreshes everything: it may be my own team. */
export function useGestorAction<TArgs, TResult>(run: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: run, onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }) })
}
