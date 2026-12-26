import { placesOf } from './plan'
import type { ShareStatus } from '@/data/money'
import { longDate } from '@/lib/format'
import type { DemoDb, DemoEvent, DemoShare, DemoTeam, Position, Profile, RsvpStatus } from './types'

// The sample team the demo opens with. Dates are worked out from "now", so the next game is
// always ahead, whatever day the demo is opened.

export const SAMPLE_USER_ID = '00000000-0000-4000-8000-000000000001'
export const DEMO_TEAM_ID = 'team-quintas'

const DAY = 24 * 60 * 60 * 1000

/** The next given weekday (0 = Sunday) at hh:mm, local time, at least an hour from now. */
export function nextWeekdayAt(now: Date, weekday: number, hours: number, minutes = 0): Date {
  const d = new Date(now)
  d.setHours(hours, minutes, 0, 0)
  let add = (weekday - d.getDay() + 7) % 7
  if (add === 0 && d.getTime() - now.getTime() < 60 * 60 * 1000) add = 7
  d.setDate(d.getDate() + add)
  return d
}

const iso = (d: Date) => d.toISOString()
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY)
const addHours = (d: Date, hours: number) => new Date(d.getTime() + hours * 60 * 60 * 1000)

const TEAMMATES: [id: string, name: string, position: Position, score: number][] = [
  ['u-tr', 'Tiago R.', 'mid', 8],
  ['u-ma', 'Miguel A.', 'fixo', 6],
  ['u-af', 'André F.', 'fwd', 7],
  ['u-bl', 'Bruno L.', 'def', 5],
  ['u-hc', 'Hugo C.', 'ala', 6],
  ['u-nv', 'Nuno V.', 'pivo', 8],
  ['u-rp', 'Ricardo P.', 'def', 6],
  ['u-db', 'Diogo B.', 'any', 5],
  ['u-ps', 'Pedro S.', 'fwd', 7],
  ['u-ft', 'Filipe T.', 'gk', 6],
  ['u-lg', 'Luís G.', 'def', 6],
]

export function seedDemo(now: Date, me = SAMPLE_USER_ID): DemoDb {
  const created = addDays(now, -70)
  const profile = (id: string, name: string, position: Position): Profile => ({
    id,
    display_name: name,
    position,
    locale: 'pt-PT',
    email_alerts: true,
    created_at: iso(created),
    updated_at: iso(created),
  })

  const profiles: Record<string, Profile> = { [me]: profile(me, 'Jogador Demo', 'mid') }
  for (const [id, name, position] of TEAMMATES) profiles[id] = profile(id, name, position)

  const team = DEMO_TEAM_ID
  const game = nextWeekdayAt(now, 4, 21) // Thursday 21:00
  const training = nextWeekdayAt(now, 6, 10) // Saturday 10:00
  const gameEvent = (id: string, startsAt: Date): DemoEvent => ({
    id,
    team_id: team,
    kind: 'game',
    starts_at: iso(startsAt),
    ends_at: iso(addHours(startsAt, 1)),
    venue_id: 'venue-bairro',
    min_players: 10,
    cost_cents: 5000,
    rsvp_deadline: iso(addDays(startsAt, -1)),
    repeats: 'todas as quintas',
  })

  const events: DemoEvent[] = [
    gameEvent('e-past2', addDays(game, -14)),
    gameEvent('e-past1', addDays(game, -7)),
    // Nobody has written down who paid for this one yet.
    {
      id: 'e-past-training',
      team_id: team,
      kind: 'training',
      starts_at: iso(addDays(training, -7)),
      ends_at: iso(addHours(addDays(training, -7), 1.5)),
      venue_id: 'venue-parque',
      min_players: 6,
      cost_cents: 3000,
      rsvp_deadline: iso(addHours(addDays(training, -7), -12)),
      repeats: '',
      series_id: null,
    },
    gameEvent('e-next', game),
    {
      id: 'e-training',
      team_id: team,
      kind: 'training',
      starts_at: iso(training),
      ends_at: iso(addHours(training, 1.5)),
      venue_id: 'venue-parque',
      min_players: 6,
      cost_cents: 0,
      rsvp_deadline: iso(addHours(training, -12)),
      repeats: 'aos sábados',
    },
    gameEvent('e-next2', addDays(game, 7)),
  ]

  const rsvp = (event_id: string, ids: string[], status: RsvpStatus) =>
    ids.map((user_id) => ({ event_id, user_id, status, updated_at: iso(addDays(now, -1)) }))
  const pastTen = [me, 'u-tr', 'u-ma', 'u-af', 'u-bl', 'u-hc', 'u-nv', 'u-rp', 'u-db', 'u-ps']

  // Last game: I paid €50 for the pitch. Two players still owe their €5, and one of them says it's paid.
  // The game before, Tiago paid and I'm the one who owes.
  const shares: DemoShare[] = []
  const pitch = (expense_id: string, statuses: Record<string, ShareStatus>) =>
    pastTen.forEach((user_id) => {
      const status = statuses[user_id] ?? 'confirmed'
      shares.push({ id: `s-${expense_id}-${user_id}`, expense_id, user_id, guest_id: null, plays: true, guests: 0, amount_cents: 500, status, claimed: status === 'claimed_paid' })
    })
  pitch('x-past1', { 'u-db': 'claimed_paid', 'u-ps': 'owed' })
  pitch('x-past2', { [me]: 'owed' })

  const pollCloses = addDays(now, 2)
  const dinnerFri = nextWeekdayAt(addDays(game, 1), 5, 20)
  const dinnerSat = addDays(dinnerFri, 1)

  return {
    profiles,
    teams: [
      {
        id: team,
        name: 'Quintas FC',
        city: 'Lisboa',
        admin_id: me,
        captain_id: me,
        max_members: 15,
        created_at: iso(created),
        trial_ends_at: iso(addDays(now, 9)),
      },
    ],
    members: [me, ...TEAMMATES.map(([id]) => id)].map((user_id) => ({ team_id: team, user_id, joined_at: iso(created) })),
    ratings: [[me, 7] as const, ...TEAMMATES.map(([id, , , score]) => [id, score] as const)].map(([user_id, score]) => ({
      team_id: team,
      user_id,
      score,
      rated_by: me,
      updated_at: iso(created),
    })),
    venues: [
      { id: 'venue-bairro', team_id: team, name: 'Campo do Bairro', area: 'Lisboa', surface: 'Relvado sintético', pin: { lat: 38.75362, lon: -9.14402 } },
      { id: 'venue-parque', team_id: team, name: 'Parque da Cidade', area: 'Lisboa', surface: 'Relva natural' },
    ],
    events,
    rsvps: [
      ...rsvp('e-past2', pastTen, 'going'),
      ...rsvp('e-past1', pastTen, 'going'),
      ...rsvp('e-past-training', [me, 'u-tr', 'u-ma', 'u-hc', 'u-nv', 'u-ps', 'u-lg'], 'going'),
      ...rsvp('e-next', ['u-tr', 'u-ma', 'u-af', 'u-bl', 'u-hc', 'u-nv'], 'going'),
      ...rsvp('e-next', ['u-rp', 'u-db'], 'maybe'),
      ...rsvp('e-next', ['u-ft', 'u-lg'], 'not_going'),
      ...rsvp('e-training', ['u-tr', 'u-ma', 'u-hc', 'u-nv'], 'going'),
      ...rsvp('e-next2', ['u-tr', 'u-af'], 'going'),
    ],
    guests: [],
    openPlayers: [
      { id: 'o-cn', display_name: 'Carlos N.', position: 'fwd', distance_km: 0.8, games: 41 },
      { id: 'o-rm', display_name: 'Rafael M.', position: 'gk', distance_km: 1.6, games: 27 },
      { id: 'o-sp', display_name: 'Sérgio P.', position: 'mid', distance_km: 2.9, games: 12 },
      { id: 'o-df', display_name: 'Daniel F.', position: 'def', distance_km: 4.1, games: 1 },
      { id: 'o-gr', display_name: 'Gonçalo R.', position: 'fwd', distance_km: 6.5, games: 19 },
      { id: 'o-vl', display_name: 'Vasco L.', position: 'mid', distance_km: 8.8, games: 0 },
    ],
    invites: [],
    lineups: [],
    polls: [
      { id: 'p-dinner', team_id: team, created_by: 'u-tr', question: 'Jantar da equipa: que dia?', closes_at: iso(pollCloses), created_at: iso(addDays(now, -1)) },
      { id: 'p-time', team_id: team, created_by: me, question: 'Jogo às 20:30 a partir do próximo mês?', closes_at: iso(addDays(now, 4)), created_at: iso(addDays(now, -2)) },
    ],
    pollOptions: [
      { id: 'po-fri', poll_id: 'p-dinner', label: longDate(dinnerFri), position: 0 },
      { id: 'po-sat', poll_id: 'p-dinner', label: longDate(dinnerSat), position: 1 },
      { id: 'po-no', poll_id: 'p-dinner', label: 'Não posso', position: 2 },
      { id: 'pt-yes', poll_id: 'p-time', label: 'Sim, 20:30', position: 0 },
      { id: 'pt-no', poll_id: 'p-time', label: 'Não, fica às 21:00', position: 1 },
    ],
    pollVotes: [
      ...['u-tr', 'u-ma', 'u-af', 'u-nv'].map((user_id) => ({ poll_id: 'p-dinner', user_id, option_id: 'po-fri' })),
      ...['u-bl', 'u-hc', 'u-rp'].map((user_id) => ({ poll_id: 'p-dinner', user_id, option_id: 'po-sat' })),
      { poll_id: 'p-dinner', user_id: 'u-ft', option_id: 'po-no' },
      ...[me, 'u-tr', 'u-ma', 'u-af', 'u-bl', 'u-hc', 'u-nv'].map((user_id) => ({ poll_id: 'p-time', user_id, option_id: 'pt-yes' })),
      ...['u-rp', 'u-db', 'u-ps', 'u-lg'].map((user_id) => ({ poll_id: 'p-time', user_id, option_id: 'pt-no' })),
    ],
    expenses: [
      { id: 'x-past2', team_id: team, event_id: 'e-past2', description: 'Campo', total_cents: 5000, paid_by: 'u-tr', created_at: iso(addDays(game, -14)) },
      { id: 'x-past1', team_id: team, event_id: 'e-past1', description: 'Campo', total_cents: 5000, paid_by: me, created_at: iso(addDays(game, -7)) },
    ],
    shares,
    prefs: [
      { user_id: me, open_for_match: true, max_distance_km: 5, available_days: [3, 5], area_label: 'Alvalade, Lisboa', point: { lat: 38.75, lon: -9.14 }, adult: true, past_games: 34, attendance_pct: 92 },
    ],
    reminders: [],
  }
}

/** The code in a team's invite link. The sample team's is fixed, so its link works in any browser. */
export const inviteCodeOf = (team: DemoTeam): string => (team.id === DEMO_TEAM_ID ? 'QUINTAS' : (team.invite_code ?? ''))

/** Default settings for a new account, so "Aberto para jogo" is there from the start. */
export function addPrefs(db: DemoDb, userId: string) {
  if (db.prefs.some((p) => p.user_id === userId)) return
  db.prefs.push({ user_id: userId, open_for_match: false, max_distance_km: 5, available_days: [], area_label: 'Lisboa', past_games: 0, attendance_pct: null })
}

/** Joins a team as a plain member, with no score yet. False when the team is full. */
export function joinTeam(db: DemoDb, teamId: string, userId: string, now: Date): boolean {
  const team = db.teams.find((t) => t.id === teamId)
  if (!team) return false
  if (db.members.filter((m) => m.team_id === team.id).length >= placesOf(db, team, now)) return false
  db.members.push({ team_id: team.id, user_id: userId, joined_at: now.toISOString() })
  return true
}

/** The quick "jogador novo": a new account that's already in the sample team. */
export function addNewPlayer(db: DemoDb, userId: string, now: Date): boolean {
  addPrefs(db, userId)
  return joinTeam(db, DEMO_TEAM_ID, userId, now)
}

/** Made-up players who "accept" a new team's invite link: name, position, answer to the next game. */
export const JOINERS: [name: string, position: Position, answer: RsvpStatus | null][] = [
  ['Paulo M.', 'gk', 'going'],
  ['Rui S.', 'def', 'going'],
  ['Vítor C.', 'mid', 'going'],
  ['Fábio N.', 'fwd', 'going'],
  ['Gil A.', 'def', 'going'],
  ['Marco T.', 'mid', 'going'],
  ['Jorge B.', 'fwd', 'maybe'],
  ['Sandro P.', 'def', 'not_going'],
  ['Nelson F.', 'mid', null],
]
