import type { Role } from './teams'

// What the poll screens read and do. As with teams and games, two sources implement it: the real
// database (livePolls.ts) and the demo (demo.ts).

export interface VoterVM {
  id: string
  /** Empty for someone who has left the team: their name is no longer ours to show. */
  name: string
  initials: string
  isMe: boolean
  /** Null: hasn't voted, or took the vote back. */
  optionId: string | null
}

export interface PollVM {
  id: string
  question: string
  /** Null when whoever asked has left the team. */
  author: { name: string; isMe: boolean; role: 'captain' | 'admin' | null } | null
  closesAt: string
  /** When "Lembrar" was last used. */
  remindedAt: string | null
  options: { id: string; label: string }[]
  /** Everyone in the team, me first. */
  voters: VoterVM[]
}

export interface PollDetailVM {
  team: { id: string; name: string }
  role: Role
  poll: PollVM
}

export interface PollsVM {
  team: { id: string; name: string }
  role: Role
  /** Open ones, the first to close first. Then those that closed in the last week. */
  polls: PollVM[]
}

export interface PollInput {
  question: string
  options: string[]
  closesInDays: number
}

export interface Reminder {
  people: number
  /** Those who will only see it when they open the app. */
  withoutPush: number
  /** At night it waits for the morning. */
  sendsAt: string
}

export interface PollsApi {
  /** Polls of the chosen team, or of the first one when none is chosen. */
  getPolls(teamId: string | null): Promise<PollsVM>
  /** Any poll I can see, whichever team is on screen, however long ago it closed. */
  getPoll(pollId: string): Promise<PollDetailVM>
  createPoll(teamId: string, input: PollInput): Promise<string>
  /** `tappedAt` is by this device's clock. Returns the option that counts now, which is another one if I voted later somewhere else. */
  vote(pollId: string, optionId: string | null, tappedAt: number): Promise<string | null>
  remind(pollId: string): Promise<Reminder>
}

export const MAX_OPTIONS = 6
/** How long a closed poll stays on Início and Equipa, so people can see how it ended. */
export const SHOW_CLOSED_MS = 7 * 24 * 60 * 60 * 1000

const closes = (poll: PollVM) => new Date(poll.closesAt).getTime()
export const isClosed = (poll: PollVM, now = Date.now()) => closes(poll) <= now

export const byClosing = (now = Date.now()) => (a: PollVM, b: PollVM) =>
  Number(isClosed(a, now)) - Number(isClosed(b, now)) || (isClosed(a, now) ? closes(b) - closes(a) : closes(a) - closes(b))

/** Me first, then by name. */
export const byMeName = (a: VoterVM, b: VoterVM) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name, 'pt')

export function pollTally(poll: PollVM) {
  const voted = poll.voters.filter((v) => v.optionId !== null).length
  return {
    voted,
    total: poll.voters.length,
    left: poll.voters.length - voted,
    mine: poll.voters.find((v) => v.isMe)?.optionId ?? null,
    options: poll.options.map((option) => {
      const voters = poll.voters.filter((v) => v.optionId === option.id)
      return { ...option, voters, count: voters.length, pct: voted ? Math.round((voters.length / voted) * 100) : 0 }
    }),
  }
}

export function withMyVote(poll: PollVM, optionId: string | null): PollVM {
  return { ...poll, voters: poll.voters.map((v) => (v.isMe ? { ...v, optionId } : v)) }
}

/** The same for a vote that hasn't reached the server. Once the poll has closed, it's too late for it to count. */
export const withUnsentVote = (poll: PollVM, vote: { optionId: string | null } | undefined, now = Date.now()) =>
  vote && !isClosed(poll, now) ? withMyVote(poll, vote.optionId) : poll
