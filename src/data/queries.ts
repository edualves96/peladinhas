import { ask } from '@/components/ask'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { getDemoApi, type DemoApi } from '@/demo/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { IS_DEMO } from '@/lib/demoMode'
import { clearCache, queryClient } from '@/lib/queryClient'
import { getCoachStatus } from './coachStatus'
import { setCurrentTeam, useCurrentTeamId } from './currentTeam'
import { demoGames, demoMatches, demoMoney, demoPlan, demoPlayers, demoPolls, demoTeams } from './demo'
import { withMyAnswer, type Answer, type GameDetailVM, type GamesApi, type GamesVM, type GameVM, type RsvpStatus } from './games'
import { liveTeams } from './live'
import { liveGames } from './liveGames'
import { liveMatches } from './liveMatches'
import { liveMoney } from './liveMoney'
import { livePlan } from './livePlan'
import { livePlayers } from './livePlayers'
import { livePolls } from './livePolls'
import { getManagerRole } from './managerRole'
import type { MatchesApi, OpenTeamInput, OpenTeamVM } from './matches'
import { withMyStatus, withUnsentClaim, type MoneyApi, type PaymentDetailVM, type PaymentsVM, type PaymentVM } from './money'
import { getAlerts, isAbout, markAlertsRead, remindGame, type AlertsAbout } from './notifications'
import { createOutbox, gameVotes, outboxKey, paidClaims, pollVotes, type GameVote, type PaidClaim, type Pending, type PollVote } from './outbox'
import type { PlanApi } from './plan'
import type { GuestPaymentVM, MatchSettingsInput, MatchSettingsVM, PlayersApi } from './players'
import { withMyVote, withUnsentVote, type PollDetailVM, type PollsApi, type PollsVM, type PollVM } from './polls'
import { idsOn, withSides, type Sides } from './sides'
import { RefusedError, type TeamsApi, type TeamVM } from './teams'

// Data for the screens beyond login. Teams (M1), games (M2), polls (M4), payments (M5), finding players (M6),
// the sides (M7), the plan (M8) and matches against other teams (M10) come from the real database, or from the demo in the demo build. The rest still exists only in
// the demo: as each milestone lands, its hooks move up to the first part.

export function useUserKey() {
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
export function withoutRefused<T extends { data: unknown; error: Error | null }>(query: T): T {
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

/** One team of mine, whichever is on screen. */
export const useTeam = (teamId: string) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...options, queryKey: [...key, 'team', teamId], queryFn: () => teams().getTeam(teamId) }))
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

/** The captain's scores, for making the sides. */
export const useRatings = (teamId: string, enabled = true) => {
  const key = useUserKey()
  return useQuery({ ...options, enabled, queryKey: [...key, 'ratings', teamId], queryFn: () => games().getRatings(teamId) })
}

/** Confirms the sides. What was saved shows at once: with a weak signal, reading the game again may fail right after. */
export function useSetSides(game: GameVM) {
  const queryClient = useQueryClient()
  const key = useUserKey()
  return useMutation({
    mutationFn: (sides: Sides) => games().setSides(game.id, idsOn(game, sides, 'bibs'), idsOn(game, sides, 'no_bibs')),
    onSuccess: async (_, sides) => {
      // Anything loading right now may have been read before this was saved.
      await queryClient.cancelQueries({ queryKey: key })
      const put = (g: GameVM): GameVM => (g.id === game.id ? withSides(g, sides) : g)
      queryClient.setQueriesData<GamesVM>({ queryKey: [...key, 'games'] }, (old) => old && { ...old, games: old.games.map(put) })
      queryClient.setQueriesData<GameDetailVM>({ queryKey: [...key, 'game'] }, (old) => old && { ...old, game: put(old.game) })
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/** Runs one change to a game (not an answer, see useRsvp), then refreshes what's on screen. */
export function useGameAction<TArgs extends unknown[], TResult>(run: (api: GamesApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(games(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- matches against other teams: real only ----------

const matches = (): MatchesApi => (IS_DEMO ? demoMatches() : liveMatches)

/** Teams this one has already played, to challenge again without a link. */
export const usePastOpponents = (teamId: string, enabled: boolean) => {
  const key = useUserKey()
  return useQuery({ ...options, enabled: enabled && !IS_DEMO, queryKey: [...key, 'past-opponents', teamId], queryFn: () => matches().getPastOpponents(teamId) })
}

/** What a challenge's link shows. Never kept on the device: a yes is about how the match is right now. */
export const useChallenge = (code: string) => {
  const key = useUserKey()
  return useQuery({ ...live, meta: { saved: false }, queryKey: [...key, 'challenge', code], queryFn: () => matches().getChallenge(code) })
}

/** Challenges waiting for an answer from the teams I run. */
export const useMyChallenges = () => {
  const key = useUserKey()
  return useQuery({ ...live, enabled: !IS_DEMO, queryKey: [...key, 'my-challenges'], queryFn: () => matches().getMyChallenges() })
}

/** Matches my team has played, its record and each player's numbers. */
export const useTeamResults = (teamId: string) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...options, enabled: teamId !== '' && !IS_DEMO, queryKey: [...key, 'results', teamId], queryFn: () => matches().getTeamResults(teamId) }))
}

/** "Aberta a desafios". Never kept on the device: it has a phone number, and it's only for whoever is captain or admin now. */
export const useOpenTeam = (teamId: string, enabled = true) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...options, enabled: enabled && teamId !== '' && !IS_DEMO, meta: { saved: false }, queryKey: [...key, 'open-team', teamId], queryFn: () => matches().getOpenTeam(teamId) }))
}

/** Shown at once, so days can be tapped one after the other. */
export function useSaveOpenTeam(teamId: string) {
  const queryClient = useQueryClient()
  const key = [...useUserKey(), 'open-team', teamId]
  return useMutation({
    scope: { id: `open-team ${teamId}` },
    mutationFn: (input: OpenTeamInput) => matches().saveOpenTeam(teamId, input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<OpenTeamVM>(key, (old) => old && { ...old, ...input, adult: old.adult || input.adult })
    },
    onSettled: () => {
      if (queryClient.isMutating() === 1) return queryClient.invalidateQueries({ queryKey: ['app'] })
    },
  })
}

/** Teams open to challenges near this match's pitch. Like useFindPlayers: not saved, and not asked again by itself. */
export const useFindOpponents = (gameId: string, enabled: boolean) => {
  const key = useUserKey()
  return useQuery({ ...options, enabled: enabled && !IS_DEMO, queryKey: [...key, 'find-teams', gameId], queryFn: () => matches().findOpponents(gameId), staleTime: 60_000, gcTime: 60_000, refetchOnWindowFocus: false, refetchOnReconnect: false, meta: { saved: false } })
}

/** The other team's numbers. Never kept on the device: they're only for these days. */
export const useMatchContacts = (gameId: string, enabled: boolean) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...live, enabled: enabled && !IS_DEMO, meta: { saved: false }, queryKey: [...key, 'contacts', gameId], queryFn: () => matches().getContacts(gameId) }))
}

/** Runs one change to a match, then refreshes what's on screen. */
export function useMatchAction<TArgs extends unknown[], TResult>(run: (api: MatchesApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(matches(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- polls: real and demo ----------

const polls = (): PollsApi => (IS_DEMO ? demoPolls() : livePolls)

/** Polls of the team on screen: open ones, and those that closed in the last week. With my unsent votes already in place. */
export const usePolls = () => {
  const key = useUserKey()
  const userId = key[1]
  const current = useCurrentTeamId(userId)
  const pending = usePendingPollVotes()
  const query = withoutRefused(
    useQuery({
      ...live,
      queryKey: [...key, 'polls', current],
      queryFn: async () => {
        const data = await polls().getPolls(current)
        // As with games: each one is also saved on its own, so any of them opens without signal.
        for (const poll of data.polls) queryClient.setQueryData<PollDetailVM>([...key, 'poll-detail', poll.id], { team: data.team, role: data.role, poll })
        return data
      },
    }),
  )
  const data = useMemo(() => query.data && { ...query.data, polls: query.data.polls.map((p) => withPendingVote(p, pending, userId)) }, [query.data, pending, userId])
  return { ...query, data }
}

export const usePoll = (pollId: string) => {
  const key = useUserKey()
  const userId = key[1]
  const pending = usePendingPollVotes()
  const query = withoutRefused(useQuery({ ...live, queryKey: [...key, 'poll-detail', pollId], queryFn: () => polls().getPoll(pollId) }))
  const data = useMemo(() => query.data && { ...query.data, poll: withPendingVote(query.data.poll, pending, userId) }, [query.data, pending, userId])
  return { ...query, data }
}

/** Runs one change to a poll (not a vote, see useVote), then refreshes what's on screen. */
export function usePollAction<TArgs extends unknown[], TResult>(run: (api: PollsApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(polls(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/** "Lembrar" for a poll, for the captain and admin. */
export function useRemindPoll(pollId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => polls().remind(pollId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- payments: real and demo ----------

const money = (): MoneyApi => (IS_DEMO ? demoMoney() : liveMoney)

/** What was paid for the pitch in the team on screen, and who still owes. With my unsent "Já paguei" already in place. */
export const usePayments = () => {
  const key = useUserKey()
  const userId = key[1]
  const current = useCurrentTeamId(userId)
  const pending = usePendingClaims()
  const query = withoutRefused(
    useQuery({
      ...live,
      queryKey: [...key, 'payments', current],
      queryFn: async () => {
        const data = await money().getPayments(current)
        // As with games: each one is also saved on its own, so any of them opens without signal.
        for (const payment of data.payments) queryClient.setQueryData<PaymentDetailVM>([...key, 'payment', payment.id], { team: data.team, role: data.role, payment })
        return data
      },
    }),
  )
  const data = useMemo(() => query.data && { ...query.data, payments: query.data.payments.map((p) => withPendingClaim(p, pending, userId)) }, [query.data, pending, userId])
  return { ...query, data }
}

export const usePayment = (paymentId: string) => {
  const key = useUserKey()
  const userId = key[1]
  const pending = usePendingClaims()
  const query = withoutRefused(useQuery({ ...live, queryKey: [...key, 'payment', paymentId], queryFn: () => money().getPayment(paymentId) }))
  const data = useMemo(() => query.data && { ...query.data, payment: withPendingClaim(query.data.payment, pending, userId) }, [query.data, pending, userId])
  return { ...query, data }
}

/** Runs one change to a payment (not "Já paguei", see useClaim), then refreshes what's on screen. */
export function usePaymentAction<TArgs extends unknown[], TResult>(run: (api: MoneyApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(money(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/** "Lembrar" for a payment: whoever paid, the captain and the admin. */
export function useRemindPayment(paymentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => money().remind(paymentId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- the plan: real and demo ----------

const plans = (): PlanApi => (IS_DEMO ? demoPlan() : livePlan)

/** What a team pays for the app and until when. `waiting`: a payment was just made, so it asks every few seconds until it's here. */
export const useTeamPlan = (teamId: string, waiting = false) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...options, enabled: teamId !== '', queryKey: [...key, 'plan', teamId], queryFn: () => plans().getTeamPlan(teamId), refetchInterval: waiting ? 3_000 : false }))
}

/** Whether a new team would have free days. */
export const useNewTeamPlan = () => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'new-team-plan'], queryFn: () => plans().getNewTeamPlan() })
}

/** Paying for the plan, or splitting it, then refreshing what's on screen. */
export function usePlanAction<TArgs extends unknown[], TResult>(run: (api: PlanApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(plans(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

/** Whether this person runs the app, and so sees the way into the dashboard. The demo has none. */
export const useManagerRole = () => {
  const key = useUserKey()
  return useQuery({ ...options, enabled: !IS_DEMO, queryKey: [...key, 'manager-role'], queryFn: () => (IS_DEMO ? null : getManagerRole()) })
}

/** Whether The Coach is there for me, and how many messages I have left today. */
export const useCoachStatus = () => {
  const key = useUserKey()
  return useQuery({ ...options, enabled: !IS_DEMO, staleTime: 60_000, queryKey: [...key, 'coach'], queryFn: () => (IS_DEMO ? null : getCoachStatus()) })
}

// ---------- finding players: real and demo ----------

const players = (): PlayersApi => (IS_DEMO ? demoPlayers() : livePlayers)

/** "Aberto para jogo". Null before choosing an area. */
export const useMatchSettings = () => {
  const key = useUserKey()
  return useQuery({ ...options, queryKey: [...key, 'match-settings'], queryFn: () => players().getSettings() })
}

/** Shown at once, so days can be tapped one after the other. */
export function useSaveMatchSettings() {
  const queryClient = useQueryClient()
  const key = [...useUserKey(), 'match-settings']
  return useMutation({
    scope: { id: 'match-settings' },
    mutationFn: (input: MatchSettingsInput) => players().saveSettings(input),
    onMutate: async ({ open, maxKm, days, adult }) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<MatchSettingsVM | null>(key, (old) => old && { ...old, open, maxKm, days, adult: old.adult || adult })
    },
    onSettled: () => {
      if (queryClient.isMutating() === 1) void queryClient.invalidateQueries({ queryKey: ['app'] })
    },
  })
}

/**
 * Who's open for a match near this game's pitch. Never saved on the device: these are people from outside
 * the team. And not asked again by itself, because each search counts.
 */
export const useFindPlayers = (gameId: string, enabled: boolean) => {
  const key = useUserKey()
  return useQuery({ ...options, enabled, queryKey: [...key, 'find', gameId], queryFn: () => players().find(gameId), staleTime: IS_DEMO ? 0 : 60_000, gcTime: 60_000, refetchOnWindowFocus: false, refetchOnReconnect: false, meta: { saved: false } })
}

/** Games other teams invited me to. */
export const useMyInvites = () => {
  const key = useUserKey()
  return useQuery({ ...live, queryKey: [...key, 'my-invites'], queryFn: () => players().getMyInvites() })
}

/** My part of the pitch in games where I was found, with my unsent "Já paguei" already in place. */
export const useGuestPayments = () => {
  const key = useUserKey()
  const userId = key[1]
  const pending = usePendingClaims()
  const query = useQuery({ ...live, queryKey: [...key, 'guest-payments'], queryFn: () => players().getMyPayments() })
  const data = useMemo(
    () =>
      query.data?.map((p): GuestPaymentVM => {
        const claim = pending.get(outboxKey(userId, p.id))
        return claim && p.status !== 'confirmed' ? { ...p, status: claim.paid ? 'claimed_paid' : 'owed' } : p
      }),
    [query.data, pending, userId],
  )
  return { ...query, data }
}

/** Runs one change about finding players, then refreshes what's on screen. */
export function usePlayersAction<TArgs extends unknown[], TResult>(run: (api: PlayersApi, ...args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (args: TArgs) => run(players(), ...args),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- alerts: real only ----------

/** The bell. */
export const useAlerts = () => {
  const key = useUserKey()
  // On a tournament's page there may be nobody logged in, and so no alerts.
  return useQuery({ ...live, enabled: !IS_DEMO && key[1] !== 'anon', queryKey: [...key, 'alerts'], queryFn: getAlerts })
}

/** Marks what's on screen as read. Without signal it waits for the next time. */
export function useReadAlerts(about: AlertsAbout) {
  const queryClient = useQueryClient()
  const alerts = useAlerts()
  const unread = alerts.data?.some((a) => a.unread && isAbout(a, about)) ?? false
  const { mutate } = useMutation({
    mutationFn: async () => void (!IS_DEMO && (await markAlertsRead(about))),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['app'], predicate: (q) => q.queryKey[2] === 'alerts' }),
  })
  useEffect(() => {
    if (unread) mutate()
  }, [unread, mutate])
}

/** "Lembrar" for a game, for the captain and admin. */
export function useRemind(gameId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => remindGame(gameId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['app'] }),
  })
}

// ---------- my answers: saved on the device first, sent when there's signal ----------

const online = () => IS_DEMO || navigator.onLine

/** After a refusal, everything is asked again: the reason for it should be on the screen too. */
const onRefused = ({ userId }: { userId: string }) => void queryClient.invalidateQueries({ queryKey: ['app', userId] })

const gameOutbox = createOutbox({
  ...gameVotes(),
  online,
  onRefused,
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

const pollOutbox = createOutbox({
  ...pollVotes(),
  online,
  onRefused,
  send: (vote) => polls().vote(vote.pollId, vote.optionId, vote.tappedAt),
  onSent: async (vote, optionId) => {
    const key = ['app', vote.userId]
    await queryClient.cancelQueries({ queryKey: key })
    const put = (poll: PollVM): PollVM => (poll.id === vote.pollId ? withMyVote(poll, optionId) : poll)
    queryClient.setQueriesData<PollsVM>({ queryKey: [...key, 'polls'] }, (old) => old && { ...old, polls: old.polls.map(put) })
    queryClient.setQueriesData<PollDetailVM>({ queryKey: [...key, 'poll-detail'] }, (old) => old && { ...old, poll: put(old.poll) })
    void queryClient.invalidateQueries({ queryKey: key })
  },
})

const claimOutbox = createOutbox({
  ...paidClaims(),
  online,
  onRefused,
  send: (claim) => money().claim(claim.paymentId, claim.paid, claim.tappedAt),
  onSent: async (claim, status) => {
    const key = ['app', claim.userId]
    await queryClient.cancelQueries({ queryKey: key })
    const put = (payment: PaymentVM): PaymentVM => (payment.id === claim.paymentId ? withMyStatus(payment, status) : payment)
    queryClient.setQueriesData<PaymentsVM>({ queryKey: [...key, 'payments'] }, (old) => old && { ...old, payments: old.payments.map(put) })
    queryClient.setQueriesData<PaymentDetailVM>({ queryKey: [...key, 'payment'] }, (old) => old && { ...old, payment: put(old.payment) })
    queryClient.setQueriesData<GuestPaymentVM[]>({ queryKey: [...key, 'guest-payments'] }, (old) => old?.map((p) => (p.id === claim.paymentId ? { ...p, status } : p)))
    void queryClient.invalidateQueries({ queryKey: key })
  },
})

const outboxes = [gameOutbox, pollOutbox, claimOutbox]

const usePendingVotes = () => useSyncExternalStore(gameOutbox.subscribe, gameOutbox.pending)
const usePendingPollVotes = () => useSyncExternalStore(pollOutbox.subscribe, pollOutbox.pending)
const usePendingClaims = () => useSyncExternalStore(claimOutbox.subscribe, claimOutbox.pending)

const withPendingVote = (poll: PollVM, pending: ReadonlyMap<string, Pending<PollVote>>, userId: string) => withUnsentVote(poll, pending.get(outboxKey(userId, poll.id)))

const withPendingClaim = (payment: PaymentVM, pending: ReadonlyMap<string, Pending<PaidClaim>>, userId: string) => withUnsentClaim(payment, pending.get(outboxKey(userId, payment.id)))

function withPending(game: GameVM, pending: ReadonlyMap<string, Pending<GameVote>>, userId: string): GameVM {
  const vote = pending.get(outboxKey(userId, game.id))
  if (!vote) return game
  const answer: Answer = { status: vote.status, late: vote.tappedAt > new Date(game.deadline).getTime() }
  return withMyAnswer(game, answer)
}

/** My answer to one game: give it, whether it's still waiting for signal, and why it was refused if it was. */
export function useRsvp(gameId: string) {
  const userId = useUserKey()[1]
  const vote = usePendingVotes().get(outboxKey(userId, gameId))
  const refusal = useSyncExternalStore(gameOutbox.subscribe, () => gameOutbox.refusal(userId, gameId))
  return {
    answer: (status: RsvpStatus | null) => void gameOutbox.add({ userId, gameId, status, tappedAt: Date.now() }),
    waiting: vote?.waiting ?? false,
    refusal,
  }
}

/** The same, for my vote in one poll. */
export function useVote(pollId: string) {
  const userId = useUserKey()[1]
  const vote = usePendingPollVotes().get(outboxKey(userId, pollId))
  const refusal = useSyncExternalStore(pollOutbox.subscribe, () => pollOutbox.refusal(userId, pollId))
  return {
    vote: (optionId: string | null) => void pollOutbox.add({ userId, pollId, optionId, tappedAt: Date.now() }),
    waiting: vote?.waiting ?? false,
    refusal,
  }
}

/** The same, for "Já paguei" in one payment. */
export function useClaim(paymentId: string) {
  const userId = useUserKey()[1]
  const claim = usePendingClaims().get(outboxKey(userId, paymentId))
  const refusal = useSyncExternalStore(claimOutbox.subscribe, () => claimOutbox.refusal(userId, paymentId))
  return {
    claim: (paid: boolean) => void claimOutbox.add({ userId, paymentId, paid, tappedAt: Date.now() }),
    waiting: claim?.waiting ?? false,
    refusal,
  }
}

/** Sends unsent answers when the app opens, comes back to the front, gets signal or renews the login. */
export function useSendAnswers(userId: string, accessToken: string) {
  useEffect(() => {
    for (const outbox of outboxes) void outbox.start(userId)
    const flush = () => outboxes.forEach((outbox) => void outbox.flush())
    const send = () => document.visibilityState === 'visible' && flush()
    window.addEventListener('online', send)
    document.addEventListener('visibilitychange', send)
    return () => {
      window.removeEventListener('online', send)
      document.removeEventListener('visibilitychange', send)
      for (const outbox of outboxes) outbox.stop()
    }
  }, [userId])
  useEffect(() => outboxes.forEach((outbox) => void outbox.flush()), [accessToken])
}

/** For logging out: whether some answers would be lost, and forgetting them. */
export function useUnsentAnswers() {
  const userId = useUserKey()[1]
  const pending = [...usePendingVotes().values(), ...usePendingPollVotes().values(), ...usePendingClaims().values()]
  return { any: pending.some((v) => v.userId === userId), forget: () => outboxes.forEach((outbox) => outbox.clear(userId)) }
}

// ---------- the rest: demo only, for now ----------

const demo = (): DemoApi => getDemoApi()

/** Refreshes every screen when the demo data changes (votes, invites being "accepted", …). */
export function useDemoLiveData() {
  const queryClient = useQueryClient()
  useEffect(() => demo().subscribe(() => void queryClient.invalidateQueries({ queryKey: ['app'] })), [queryClient])
}

export const useEventDetail = (eventId: string) => {
  const key = useUserKey()
  return withoutRefused(useQuery({ ...options, queryKey: [...key, 'event', eventId], queryFn: () => demo().getEvent(eventId) }))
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
export async function confirmAndResetDemo(question: string, action: string) {
  if (await ask(question, action)) void resetDemo()
}
