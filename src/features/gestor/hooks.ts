import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type UseMutationResult } from '@tanstack/react-query'
import { getCoachChats, getCoachRecord, getLog, getManagedTeam, getManagedTeams, getManagedTournament, getManagedTournaments, getManagers, getStats } from '@/data/liveManagers'
import { CHATS, type CoachChat } from '@/data/managers'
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
export const useCoachRecord = () => useGestorQuery(['coach'], getCoachRecord)

/** What people wrote to The Coach, the latest first, and older ones on request. */
export function useCoachChats() {
  const key = useUserKey()
  return withoutRefused(
    useInfiniteQuery({
      queryKey: [...key, 'gestor', 'coach-chats'],
      queryFn: ({ pageParam }) => getCoachChats(pageParam),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (last: CoachChat[]) => (last.length === CHATS ? last.at(-1)!.lastAt : undefined),
      retry: false,
      meta: { saved: false },
    }),
  )
}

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

/**
 * Sends a form, then tells its page how it went. Not with the callbacks of `mutate`: by then the page has refreshed and
 * started a new form, and the callbacks of a form that's gone never run.
 */
export function send<TArgs, TResult>(action: UseMutationResult<TResult, Error, TArgs>, args: TArgs, onDone: (outcome: Outcome) => void, text: (result: TResult) => string) {
  action.mutateAsync(args).then(
    (result) => onDone({ text: text(result) }),
    (error: Error) => refused(error) && onDone({ error }),
  )
}
