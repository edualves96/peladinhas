import { getDemoApi } from '@/demo/api'
import type { TeamsApi } from './teams'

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
