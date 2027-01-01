// The four things The Coach can prepare: what the AI fills in, and the checks it has to pass before the app shows it as a card.
// The limits are the same as in the app's forms. Nothing here creates anything.
//
// No imports: the app uses this file too (src/features/coach).

/** What private.coach_context() answers. Times are Portugal's, as "2027-01-07 21:00". */
export interface Facts {
  now: string
  teams: TeamFacts[]
}

export interface TeamFacts {
  id: string
  name: string
  admin: boolean
  captain: boolean
  paused: boolean
  /** Only for the admin. */
  plan: { enforced: boolean; free: boolean; on_trial: boolean; last_day: string | null } | null
  /** It already has a game or a training every week. */
  weekly: boolean
  next: { kind: string; at: string; venue: string }[]
  usual: { venue: string; address: string; time: string; duration: number; min_players: number; cost_cents: number; deadline_hours: number } | null
  /** Started, and nobody wrote down who paid. */
  unpaid: { id: string; kind: string; at: string; venue: string; cost_cents: number }[]
}

export interface TournamentCard {
  kind: 'tournament'
  name: string
  venue: string
  address: string
  /** "2027-02-14" */
  startsOn: string
  format: 'league' | 'knockout' | 'groups'
  /** Only to say what publishing will cost. */
  teams: number | null
}

export interface GameCard {
  kind: 'game'
  teamId: string
  team: string
  game: 'game' | 'training'
  date: string
  time: string
  weekly: boolean
  durationMinutes: number
  venue: string
  address: string
  minPlayers: number
  costCents: number
  deadlineHours: number
}

export interface PollCard {
  kind: 'poll'
  teamId: string
  team: string
  question: string
  options: string[]
  closesInDays: number
}

/** Who shares it isn't here: the app works it out from the game as it is when the card shows. */
export interface CostCard {
  kind: 'cost'
  teamId: string
  team: string
  eventId: string
  /** "2027-01-07 21:00" */
  at: string
  venue: string
  totalCents: number
}

export type CoachCard = TournamentCard | GameCard | PollCard | CostCard

// ---------- what the AI sees ----------

const text = (description: string) => ({ type: 'string', description })
const maybe = (type: 'string' | 'integer' | 'number', description: string) => ({ type: [type, 'null'], description })
const tool = <const T extends string>(name: T, description: string, properties: Record<string, object>) => ({
  name,
  description,
  strict: true,
  input_schema: { type: 'object' as const, properties, required: Object.keys(properties), additionalProperties: false },
})

const TEAM = text('O código da equipa, como "E1".')

/** Made only when asked for: the app uses this file too, and has no use for them. */
export const makeTools = () => [
  tool('prepare_tournament', 'Mostra um cartão para criar um torneio. Obrigatório: nome, onde se joga, primeiro dia e formato.', {
    name: text('O nome do torneio, de 3 a 60 letras, como a pessoa o disse.'),
    venue: text('Onde se joga.'),
    address: maybe('string', 'A morada, se a pessoa a disse.'),
    first_day: text('O primeiro dia, como "2027-02-14".'),
    format: { type: 'string', enum: ['league', 'knockout', 'groups'], description: 'league: todos contra todos. knockout: eliminatórias. groups: grupos e depois eliminatórias.' },
    teams: maybe('integer', 'Quantas equipas espera ter, se a pessoa o disse. Serve só para mostrar o preço.'),
  }),
  tool('prepare_game', 'Mostra um cartão para marcar um jogo ou um treino de uma equipa em que a pessoa é capitão ou admin. Obrigatório: dia, hora e se é todas as semanas. O campo também, se a equipa ainda não tiver um do costume.', {
    team: TEAM,
    kind: { type: 'string', enum: ['game', 'training'], description: 'game: jogo. training: treino.' },
    date: text('O dia, como "2027-01-14".'),
    time: text('A hora de começar, em 24 horas, como "21:00".'),
    weekly: { type: 'boolean', description: 'true: repete todas as semanas. false: só nesse dia.' },
    venue: maybe('string', 'O campo. null: o do costume.'),
    address: maybe('string', 'A morada do campo, se a pessoa a disse.'),
    duration_minutes: maybe('integer', 'Quanto dura. null: o do costume.'),
    min_players: maybe('integer', 'Quantos jogadores são precisos ao todo. null: o do costume.'),
    price_euros: maybe('number', 'Quanto custa o campo ao todo, em euros. null: o do costume. 0: grátis.'),
    answer_hours_before: maybe('integer', 'Até quantas horas antes se responde. null: o do costume.'),
  }),
  tool('prepare_poll', 'Mostra um cartão para publicar uma sondagem numa equipa em que a pessoa é capitão ou admin. Obrigatório: a pergunta e as opções. Se é uma pergunta de sim ou não, as opções são Sim e Não.', {
    team: TEAM,
    question: text('A pergunta, de 3 a 120 letras.'),
    options: { type: 'array', items: { type: 'string' }, description: 'De 2 a 6 opções diferentes, até 60 letras cada uma.' },
    closes_in_days: { type: 'integer', enum: [1, 2, 3, 7], description: 'Daqui a quantos dias fecha. Se a pessoa não disse: 2.' },
  }),
  tool('prepare_cost', 'Mostra um cartão para dividir pela equipa o que a pessoa pagou por um jogo que já começou e que ainda não foi dividido. Só dá para os jogos com código, como "J1".', {
    game: text('O código do jogo, como "J1".'),
    total_euros: maybe('number', 'Quanto pagou ao todo, em euros. null: o preço que já estava marcado no jogo.'),
  }),
]

// ---------- what it gets to know ----------

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const weekday = (day: string) => WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()]!
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const euros = (cents: number) => `€${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2).replace('.', ',')}`
const when = (at: string) => `${weekday(at.slice(0, 10))} ${at}`
const kindName = (kind: string) => (kind === 'training' ? 'treino' : 'jogo')

/** The same order for everyone who reads them: the text for the AI, and turning what it says back into the real ids. */
const unpaidGames = (facts: Facts) => facts.teams.flatMap((team) => team.unpaid.map((game) => ({ team, game })))

function planText({ plan, paused }: TeamFacts): string {
  if (paused) return 'em pausa, sem plano pago'
  if (!plan) return ''
  if (plan.free) return 'grátis para sempre'
  if (!plan.enforced) return 'para já não se paga nada'
  return plan.on_trial ? `dias grátis até ${plan.last_day}` : `pago até ${plan.last_day}`
}

/** The facts as text. Names go between quotes, with nothing that could pass for the end of them. */
export function describe(facts: Facts): string {
  const today = facts.now.slice(0, 10)
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1)).map((day) => `${weekday(day)} ${day}`)
  const codes = new Map(unpaidGames(facts).map(({ game }, i) => [game.id, `J${i + 1}`]))
  const teams = facts.teams.map((team, i) => {
    const role = team.admin && team.captain ? 'admin e capitão' : team.admin ? 'admin' : team.captain ? 'capitão' : 'só membro, não marca jogos nem faz sondagens'
    const plan = planText(team)
    const { usual } = team
    return [
      `E${i + 1}: ${JSON.stringify(team.name)}${i === 0 ? ' (no ecrã)' : ''}. A pessoa é ${role}.${plan && ` Plano: ${plan}.`}${team.weekly ? ' Já tem um jogo ou treino que se repete todas as semanas.' : ''}`,
      usual
        ? `  Costume: campo ${JSON.stringify(usual.venue)}, às ${usual.time}, ${usual.duration} minutos, mínimo ${usual.min_players} jogadores, ${euros(usual.cost_cents)}.`
        : '  Ainda não tem campo do costume.',
      `  A seguir: ${team.next.map((g) => `${kindName(g.kind)} ${when(g.at)} em ${JSON.stringify(g.venue)}`).join('; ') || 'nada marcado'}.`,
      ...team.unpaid.map((g) => `  Por dividir, ${codes.get(g.id)}: ${kindName(g.kind)} ${when(g.at)} em ${JSON.stringify(g.venue)}, ${g.cost_cents > 0 ? euros(g.cost_cents) : 'sem preço marcado'}.`),
    ].join('\n')
  })
  return `# Agora
É ${when(facts.now)}, hora de Portugal.
Os próximos dias: ${days.join(', ')}.

# As equipas desta pessoa
${teams.join('\n') || 'Ainda não está em nenhuma.'}`
}

// ---------- the checks ----------

/** `problem` goes back to the AI, which asks the person or explains it. */
export type Checked = { card: CoachCard } | { problem: string }

const problem = (why: string): Checked => ({ problem: why })

/** In one line, without spaces around. Anything that isn't text becomes empty. */
const line = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')
const isDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(`${day}T12:00:00Z`)) && addDays(day, 0) === day
const isWhole = (value: unknown, least: number, most: number): value is number => Number.isInteger(value) && (value as number) >= least && (value as number) <= most
/** Null when it isn't an amount between the two. */
function cents(value: unknown, least: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const all = Math.round(value * 100)
  return all >= least && all <= 100_000 ? all : null
}

/** The team behind "E1", if this person can do this in it. */
function staffTeam(facts: Facts, code: unknown, what: string): { team: TeamFacts } | { problem: string } {
  const team = facts.teams[Number(/^E([1-9]\d?)$/.exec(line(code))?.[1] ?? 0) - 1]
  if (!team) return { problem: facts.teams.length === 0 ? `A pessoa ainda não tem equipa. Para ${what}, primeiro cria uma ou entra numa.` : 'Essa equipa não existe. Usa um dos códigos E da lista.' }
  if (!team.admin && !team.captain) return { problem: `Nesta equipa a pessoa é só membro. Só o capitão e o admin podem ${what}. Explica-lhe isso.` }
  if (team.paused) return { problem: `Esta equipa está em pausa, porque o plano acabou. Não dá para ${what} até o plano ser ativado. Explica-lhe isso.` }
  return { team }
}

function tournament(input: Record<string, unknown>, facts: Facts): Checked {
  const today = facts.now.slice(0, 10)
  const [name, venue, address, startsOn] = [line(input.name), line(input.venue), line(input.address), line(input.first_day)]
  const { format, teams } = input
  if (name.length < 3 || name.length > 60) return problem('O nome do torneio tem de ter entre 3 e 60 letras. Pergunta à pessoa.')
  if (venue.length < 2 || venue.length > 80) return problem('Falta onde se joga, com 2 a 80 letras. Pergunta à pessoa.')
  if (address.length > 120) return problem('A morada tem no máximo 120 letras.')
  if (!isDay(startsOn) || startsOn < today || startsOn > addDays(today, 366)) return problem('O primeiro dia tem de existir e ser entre hoje e daqui a um ano. Pergunta à pessoa.')
  if (format !== 'league' && format !== 'knockout' && format !== 'groups') return problem('Falta o formato: liga, eliminatórias ou grupos. Pergunta à pessoa.')
  if (teams !== null && teams !== undefined && !isWhole(teams, 2, 32)) return problem('Um torneio tem entre 2 e 32 equipas. Explica-o à pessoa.')
  if (format === 'groups' && typeof teams === 'number' && teams < 6) return problem('Para grupos são precisas pelo menos 6 equipas. Propõe liga ou eliminatórias.')
  return { card: { kind: 'tournament', name, venue, address, startsOn, format, teams: typeof teams === 'number' ? teams : null } }
}

function game(input: Record<string, unknown>, facts: Facts): Checked {
  const found = staffTeam(facts, input.team, 'marcar jogos')
  if ('problem' in found) return found
  const { team } = found
  const { usual } = team
  const today = facts.now.slice(0, 10)
  const [date, time] = [line(input.date), line(input.time)]
  const venue = line(input.venue) || usual?.venue || ''
  // The usual pitch brings its address along.
  const address = line(input.address) || (usual && venue.toLowerCase() === usual.venue.toLowerCase() ? usual.address : '')
  const durationMinutes = input.duration_minutes ?? usual?.duration ?? 60
  const minPlayers = input.min_players ?? usual?.min_players ?? 10
  const deadlineHours = input.answer_hours_before ?? usual?.deadline_hours ?? 24
  const costCents = input.price_euros === null || input.price_euros === undefined ? (usual?.cost_cents ?? 0) : cents(input.price_euros, 0)
  if (input.kind !== 'game' && input.kind !== 'training') return problem('Diz se é um jogo ou um treino.')
  if (!isDay(date) || date > addDays(today, 365)) return problem('O dia tem de existir e ser no próximo ano. Pergunta à pessoa.')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return problem('Falta a hora, como "21:00". Pergunta à pessoa.')
  if (`${date} ${time}` <= facts.now) return problem('Esse dia e essa hora já passaram. Confirma com a pessoa.')
  if (typeof input.weekly !== 'boolean') return problem('Falta saber se é só uma vez ou todas as semanas. Pergunta à pessoa.')
  if (venue.length < 2 || venue.length > 60) return problem('Falta o nome do campo, com 2 a 60 letras. Pergunta à pessoa.')
  if (address.length > 160) return problem('A morada tem no máximo 160 letras.')
  if (!isWhole(durationMinutes, 15, 480)) return problem('Um jogo dura entre 15 minutos e 8 horas.')
  if (!isWhole(minPlayers, 2, 30)) return problem('O mínimo é entre 2 e 30 jogadores.')
  if (!isWhole(deadlineHours, 0, 168)) return problem('O prazo para responder é no máximo 168 horas antes.')
  if (costCents === null) return problem('O preço do campo é entre 0 e 1000 euros.')
  return { card: { kind: 'game', teamId: team.id, team: team.name, game: input.kind, date, time, weekly: input.weekly, durationMinutes, venue, address, minPlayers, costCents, deadlineHours } }
}

function poll(input: Record<string, unknown>, facts: Facts): Checked {
  const found = staffTeam(facts, input.team, 'fazer sondagens')
  if ('problem' in found) return found
  const question = line(input.question)
  const options = Array.isArray(input.options) ? input.options.map(line).filter(Boolean) : []
  if (question.length < 3 || question.length > 120) return problem('A pergunta tem de ter entre 3 e 120 letras.')
  if (options.length < 2 || options.length > 6) return problem('São precisas entre 2 e 6 opções. Pergunta à pessoa.')
  if (options.some((o) => o.length > 60)) return problem('Cada opção tem no máximo 60 letras.')
  if (new Set(options.map((o) => o.toLowerCase())).size < options.length) return problem('Há duas opções iguais.')
  if (input.closes_in_days !== 1 && input.closes_in_days !== 2 && input.closes_in_days !== 3 && input.closes_in_days !== 7) return problem('Uma sondagem fecha daqui a 1, 2, 3 ou 7 dias.')
  return { card: { kind: 'poll', teamId: found.team.id, team: found.team.name, question, options, closesInDays: input.closes_in_days } }
}

function cost(input: Record<string, unknown>, facts: Facts): Checked {
  const games = unpaidGames(facts)
  const found = games[Number(/^J([1-9]\d?)$/.exec(line(input.game))?.[1] ?? 0) - 1]
  if (!found) return problem(games.length === 0 ? 'Não há nenhum jogo por dividir. Só dá depois de o jogo começar, e durante 30 dias. Explica-lhe isso.' : 'Esse jogo não existe. Usa um dos códigos J da lista, ou pergunta qual é.')
  const totalCents = input.total_euros === null || input.total_euros === undefined ? found.game.cost_cents : cents(input.total_euros, 1)
  if (!totalCents) return problem('Falta quanto custou, entre €0,01 e €1000. Pergunta à pessoa.')
  return { card: { kind: 'cost', teamId: found.team.id, team: found.team.name, eventId: found.game.id, at: found.game.at, venue: found.game.venue, totalCents } }
}

/** What the AI filled in, as a card, or what's wrong with it. */
export function check(name: string, input: unknown, facts: Facts): Checked {
  const values = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  if (name === 'prepare_tournament') return tournament(values, facts)
  if (name === 'prepare_game') return game(values, facts)
  if (name === 'prepare_poll') return poll(values, facts)
  if (name === 'prepare_cost') return cost(values, facts)
  return problem('Essa ferramenta não existe.')
}

// ---------- the conversation ----------

/** What became of a card: nothing yet, created, or the person wants it different. */
export type Outcome = 'open' | 'done' | 'change'

export type Said = { from: 'me'; text: string } | { from: 'coach'; text: string; card?: CoachCard; outcome?: Outcome }

export const MAX_MESSAGE = 500
/** How much of the conversation goes along. The oldest is forgotten first. */
export const MAX_SAID = 12
export const MAX_SAID_LENGTH = 7000

const OUTCOMES: Record<Outcome, string> = {
  open: 'A pessoa ainda não tocou no botão, por isso nada foi criado.',
  done: 'A pessoa tocou no botão, e já está criado.',
  change: 'A pessoa quer mudar alguma coisa, por isso nada foi criado.',
}
const CARD_NAMES: Record<CoachCard['kind'], string> = { tournament: 'um torneio', game: 'um jogo ou treino', poll: 'uma sondagem', cost: 'dividir um jogo' }

/** Without the ids, which mean nothing to the AI or to whoever reads it later. */
export const withoutIds = (card: CoachCard): Record<string, unknown> => Object.fromEntries(Object.entries(card).filter(([key]) => key !== 'teamId' && key !== 'eventId'))

/** What the app knows about a card goes in the person's turn: in the AI's own, it would learn to write cards instead of preparing them. */
function note({ card, outcome }: { card?: CoachCard; outcome?: Outcome }): string {
  if (!card || !(card.kind in CARD_NAMES)) return ''
  const shown = JSON.stringify({ ...withoutIds(card), kind: undefined }).slice(0, 1200)
  return `[Nota da app: mostraste um cartão para ${CARD_NAMES[card.kind]}, com ${shown}. ${OUTCOMES[outcome ?? 'open'] ?? OUTCOMES.open}]`
}

/** The conversation as the API wants it: only text, taking turns, starting and ending with the person. Null when there's nothing to answer. */
export function toMessages(said: unknown): { role: 'user' | 'assistant'; content: string }[] | null {
  if (!Array.isArray(said)) return null
  const last = said.at(-1) as Said | undefined
  if (last?.from !== 'me' || !line(last.text) || last.text.length > MAX_MESSAGE) return null
  const turns: { role: 'user' | 'assistant'; content: string }[] = []
  let notes = ''
  for (const item of said.slice(-MAX_SAID) as Said[]) {
    const words = typeof item?.text === 'string' ? item.text.trim() : ''
    if (item?.from === 'me') {
      turns.push({ role: 'user', content: [notes, words.slice(0, MAX_MESSAGE)].filter(Boolean).join('\n\n') })
      notes = ''
    } else if (item?.from === 'coach') {
      turns.push({ role: 'assistant', content: words.slice(0, 1500) })
      notes = [notes, note(item)].filter(Boolean).join('\n')
    }
  }
  // From the newest back, as many as fit.
  let room = MAX_SAID_LENGTH
  const kept = turns.filter((t) => t.content).reverse().filter((t) => (room -= t.content.length) >= 0 || t === turns.at(-1)).reverse()
  while (kept[0]?.role === 'assistant') kept.shift()
  return kept.reduce<typeof kept>((all, turn) => {
    const before = all.at(-1)
    if (before?.role === turn.role) before.content += `\n\n${turn.content}`
    else all.push({ ...turn })
    return all
  }, [])
}

// ---------- the money ----------

/** In dollars for a million tokens, which is the same as millionths of a dollar for each. Claude Haiku 5.5, up to 100,000 tokens (2027-01-01). */
const PRICE = { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 }
export const MODEL = 'claude-haiku-5-5'
export const MAX_TOKENS = 2000
/** How many times it can ask the AI for one message: the first, and after something wrong with a card. */
export const MAX_CALLS = 3
/** Set aside before asking, in millionths of a dollar. cards.test.ts checks that no message can cost more. */
export const RESERVE = 15_000

interface Usage {
  input_tokens: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
  output_tokens: number
}

export const costOf = (usage: Usage) =>
  Math.ceil(usage.input_tokens * PRICE.input + (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite + (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead + usage.output_tokens * PRICE.output)
