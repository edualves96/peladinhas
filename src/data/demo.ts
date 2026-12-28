import { getDemoApi } from '@/demo/api'
import type { GamesApi } from './games'
import type { MatchesApi } from './matches'
import type { MoneyApi } from './money'
import type { PlanApi } from './plan'
import type { PlayersApi } from './players'
import type { PollsApi } from './polls'
import { RefusedError, type TeamsApi } from './teams'

// Teams from the demo. Each demo account has one team, so the team id isn't needed there.
export const demoTeams = (): TeamsApi => {
  const demo = getDemoApi()
  return {
    getMyTeams: () => demo.getMyTeams(),
    getTeam: () => demo.getTeam(),
    getInvite: (code) => demo.getInvite(code),
    createTeam: (input) => demo.createTeam(input),
    joinByCode: (code) => demo.joinByCode(code),
    renewInvite: () => demo.renewInvite(),
    setRating: (_teamId, memberId, score) => demo.setRating(memberId, score),
    makeCaptain: (_teamId, memberId) => demo.makeCaptain(memberId),
    makeAdmin: (_teamId, memberId) => demo.makeAdmin(memberId),
    removeMember: (_teamId, memberId) => demo.removeMember(memberId),
    leaveTeam: () => demo.leaveTeam(),
  }
}

/** Games from the demo. */
export const demoGames = (): GamesApi => {
  const demo = getDemoApi()
  return {
    getGames: () => demo.getGames(),
    getGame: (gameId) => demo.getGame(gameId),
    createGame: (_teamId, kind, input, weekly) => demo.createGame(kind, input, weekly),
    updateGame: (gameId, input, scope) => demo.updateGame(gameId, input, scope),
    setCancelled: (gameId, cancelled) => demo.setCancelled(gameId, cancelled),
    stopRepeating: (gameId) => demo.stopRepeating(gameId),
    setRsvp: (gameId, status) => demo.setRsvp(gameId, status),
    addGuest: (gameId, name) => demo.addGuest(gameId, name),
    removeGuest: (guestId) => demo.removeGuest(guestId),
    getRatings: () => demo.getRatings(),
    setSides: (gameId, bibs, noBibs) => demo.setSides(gameId, bibs, noBibs),
  }
}

/** The demo has no other teams to play against, so its screens don't offer it. */
export const demoMatches = (): MatchesApi => {
  const refused = () => Promise.reject(new RefusedError('not_allowed'))
  return {
    create: refused,
    update: refused,
    answerChange: refused,
    withdrawChange: refused,
    getPastOpponents: () => Promise.resolve([]),
    getChallenge: () => Promise.resolve({ state: 'not_found' }),
    accept: refused,
    decline: refused,
    getMyChallenges: () => Promise.resolve([]),
    saveResult: refused,
    confirmResult: refused,
    getTeamResults: refused,
    getOpenTeam: refused,
    saveTeamArea: refused,
    forgetTeamArea: refused,
    saveOpenTeam: refused,
    savePhone: refused,
    unblock: refused,
    findOpponents: refused,
    challenge: refused,
    takeBack: refused,
    block: refused,
    getContacts: refused,
  }
}

/** Polls from the demo. */
export const demoPolls = (): PollsApi => {
  const demo = getDemoApi()
  return {
    getPolls: () => demo.getPolls(),
    getPoll: (pollId) => demo.getPoll(pollId),
    createPoll: (_teamId, input) => demo.createPoll(input),
    vote: (pollId, optionId) => demo.votePoll(pollId, optionId),
    remind: (pollId) => demo.remindPoll(pollId),
  }
}

/** The pitch money from the demo. */
export const demoMoney = (): MoneyApi => {
  const demo = getDemoApi()
  return {
    getPayments: () => demo.getPayments(),
    getPayment: (paymentId) => demo.getPayment(paymentId),
    record: (gameId, input) => demo.recordPayment(gameId, input),
    remove: (paymentId) => demo.removePayment(paymentId),
    claim: (paymentId, paid) => demo.claimPayment(paymentId, paid),
    settle: (shareId, action) => demo.settleShare(shareId, action),
    remind: (paymentId) => demo.remindPayment(paymentId),
  }
}

/** The plan from the demo, where nothing is charged. */
export const demoPlan = (): PlanApi => {
  const demo = getDemoApi()
  return {
    getTeamPlan: () => demo.getTeamPlan(),
    getNewTeamPlan: () => Promise.resolve('trial'),
    startPayment: async (_teamId, input) => ({ paid: await demo.payPlan(input) }),
    // In the demo everything is paid at once.
    requestPlan: () => Promise.reject(new RefusedError('plan_off')),
    splitPayment: (planPaymentId, userIds) => demo.splitPlan(planPaymentId, userIds),
  }
}

/** Finding players from the demo. Only the team's side: nobody can invite the person trying it. */
export const demoPlayers = (): PlayersApi => {
  const demo = getDemoApi()
  return {
    getSettings: () => demo.getMatchSettings(),
    saveArea: (area, point) => demo.saveMatchArea(area, point),
    saveSettings: (input) => demo.saveMatchSettings(input),
    forgetArea: () => Promise.reject(new RefusedError('not_allowed')),
    markPitch: (venueId, point) => demo.markPitch(venueId, point),
    find: (gameId) => demo.findPlayers(gameId),
    invite: (gameId, playerIds) => demo.invitePlayers(gameId, playerIds),
    getMyInvites: () => Promise.resolve([]),
    answer: () => Promise.reject(new RefusedError('no_invite')),
    getMyPayments: () => Promise.resolve([]),
  }
}
