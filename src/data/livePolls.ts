import { initials } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { done, me, must, pickTeam, secondsSince } from './live'
import { GIVE_UP_AFTER_MS } from './outbox'
import { byClosing, byMeName, SHOW_CLOSED_MS, type PollsApi, type PollVM, type VoterVM } from './polls'
import { RefusedError, roleOf } from './teams'

// Polls from the real database.

const selectPolls = () =>
  supabase.from('polls').select('id, team_id, question, closes_at, created_by, reminded_at, poll_options(id, label, position), poll_votes(user_id, option_id)')
type PollRow = NonNullable<Awaited<ReturnType<typeof selectPolls>>['data']>[number]

const selectMembers = (teamId: string) => supabase.from('team_members').select('user_id, joined_at, profiles(display_name)').eq('team_id', teamId)
type MemberRow = NonNullable<Awaited<ReturnType<typeof selectMembers>>['data']>[number]

interface TeamRow {
  id: string
  name: string
  admin_id: string
  captain_id: string
}

function toPoll(row: PollRow, members: MemberRow[], team: TeamRow, userId: string): PollVM {
  const nameOf = new Map(members.map((m) => [m.user_id, m.profiles.display_name]))
  const votes = new Map(row.poll_votes.map((v) => [v.user_id, v.option_id]))
  const voter = (id: string, name: string): VoterVM => ({ id, name, initials: name ? initials(name) : '?', isMe: id === userId, optionId: votes.get(id) ?? null })
  const author = row.created_by ? nameOf.get(row.created_by) : undefined
  return {
    id: row.id,
    question: row.question,
    author: author
      ? { name: author, isMe: row.created_by === userId, role: row.created_by === team.captain_id ? 'captain' : row.created_by === team.admin_id ? 'admin' : null }
      : null,
    closesAt: row.closes_at,
    remindedAt: row.reminded_at,
    options: row.poll_options.sort((a, b) => a.position - b.position).map(({ id, label }) => ({ id, label })),
    voters: [
      // Whoever joined after it closed never had a vote to give.
      ...members.filter((m) => new Date(m.joined_at) < new Date(row.closes_at) || votes.has(m.user_id)).map((m) => voter(m.user_id, m.profiles.display_name)),
      // Someone who voted before it closed and has since left the team still counts.
      ...row.poll_votes.filter((v) => v.option_id && !nameOf.has(v.user_id)).map((v) => voter(v.user_id, '')),
    ].sort(byMeName),
  }
}

export const livePolls: PollsApi = {
  async getPolls(teamId) {
    const userId = me()
    const team = await pickTeam(teamId)
    const [members, polls] = await Promise.all([
      selectMembers(team.id),
      selectPolls().eq('team_id', team.id).gt('closes_at', new Date(Date.now() - SHOW_CLOSED_MS).toISOString()).order('closes_at', { ascending: false }).limit(40),
    ])
    const memberRows = must(members)
    return {
      team: { id: team.id, name: team.name },
      role: roleOf(team, userId),
      polls: must(polls).map((row) => toPoll(row, memberRows, team, userId)).sort(byClosing()),
    }
  },

  async getPoll(pollId) {
    const userId = me()
    const result = await selectPolls().eq('id', pollId).maybeSingle()
    // 22P02: the link has something that isn't an id at all.
    if (result.error && result.error.code !== '22P02') done(result)
    const row = result.data
    if (!row) throw new RefusedError('poll_not_found')
    const [team, members] = await Promise.all([
      supabase.from('teams').select('id, name, admin_id, captain_id').eq('id', row.team_id).single(),
      selectMembers(row.team_id),
    ])
    const teamRow = must(team)
    return { team: { id: teamRow.id, name: teamRow.name }, role: roleOf(teamRow, userId), poll: toPoll(row, must(members), teamRow, userId) }
  },

  createPoll: async (teamId, input) => must(await supabase.rpc('create_poll', { p_team_id: teamId, p_question: input.question, p_options: input.options, p_days: input.closesInDays })),

  async vote(pollId, optionId, tappedAt) {
    // The generated types don't know that an empty option is allowed: it takes the vote back.
    const vote = { p_poll_id: pollId, p_option_id: optionId as string, p_age_seconds: await secondsSince(tappedAt) }
    const [counts] = must(await supabase.rpc('vote_poll', vote).abortSignal(AbortSignal.timeout(GIVE_UP_AFTER_MS)))
    if (!counts) throw new Error('vote_poll returned nothing')
    return counts.option_id as string | null
  },

  async remind(pollId) {
    const [sent] = must(await supabase.rpc('remind_poll', { p_poll_id: pollId }))
    if (!sent) throw new Error('remind_poll returned nothing')
    return { people: sent.people, withoutPush: sent.without_push, sendsAt: sent.sends_at }
  },
}
