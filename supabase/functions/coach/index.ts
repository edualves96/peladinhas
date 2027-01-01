// The Coach: answers questions about the app and fills in cards, which the person then confirms in the app (docs/COACH.md).
// The database says who's asking and sets the limits. Nothing here can write in a team or a tournament.
//
// What people write never goes in the log. The database keeps it for 30 days, and only from whoever was told so.

import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0'
import { check, type CoachCard, costOf, describe, type Facts, MAX_CALLS, MAX_TOKENS, MODEL, makeTools, RESERVE, toMessages, withoutIds } from './cards.ts'
import { GUIDE } from './guide.ts'

// On this computer this is scripts/pretend-claude.mjs.
const claudeUrl = Deno.env.get('ANTHROPIC_BASE_URL') ?? 'https://api.anthropic.com'
/** For one answer of the AI, and for everything. The app waits a little longer than the second. */
const ONE_CALL = 20_000
const ALL_CALLS = 50_000

const TOOLS = makeTools() as Anthropic.Tool[]

const firstKey = (name: string): string | undefined => Object.values<string>(JSON.parse(Deno.env.get(name) ?? '{}'))[0]
const publicKey = firstKey('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')!
const secretKey = firstKey('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const database = (name: string, args: Record<string, unknown>, headers: Record<string, string>) =>
  fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15_000),
  })

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

/** The AI was asked not to, but a stray ** or # would show as it is. */
const plain = (text: string) => text.replace(/\*\*|__|`/g, '').replace(/^#{1,4} +/gm, '').trim()

interface Answer {
  text: string
  card?: CoachCard
  /** Anthropic's safety checks said no. */
  refused?: boolean
  /** In millionths of a dollar. */
  cost: number
}

/** What the Painel shows of a message. */
interface Kept {
  result: 'answered' | 'refused' | 'failed'
  answer?: string
  card?: CoachCard
}

/** Carries what was already spent when it fails, or null when it can't be known. */
class Failed extends Error {
  constructor(
    readonly cost: number | null,
    cause: unknown,
  ) {
    super('the AI did not answer', { cause })
  }
}

async function ask(client: Anthropic, facts: Facts, said: Anthropic.MessageParam[]): Promise<Answer> {
  const until = Date.now() + ALL_CALLS
  const messages = [...said]
  let cost = 0
  let text = ''

  const call = async () => {
    for (let attempt = 1; ; attempt++) {
      const left = until - Date.now()
      if (left < 2000) throw new Failed(cost, 'out of time')
      try {
        return await client.messages.create(
          {
            model: MODEL,
            max_tokens: MAX_TOKENS,
            output_config: { effort: 'low' },
            // The guide and the tools are always the same, so they're kept ready. The facts aren't, and come after.
            system: [
              { type: 'text', text: GUIDE, cache_control: { type: 'ephemeral' } },
              { type: 'text', text: describe(facts) },
            ],
            tools: TOOLS,
            tool_choice: { type: 'auto', disable_parallel_tool_use: true },
            messages,
          },
          { timeout: Math.min(ONE_CALL, left) },
        )
      } catch (error) {
        // No answer at all: it may have been written, and charged, all the same.
        if (error instanceof Anthropic.APIConnectionError) throw new Failed(null, error)
        const busy = error instanceof Anthropic.APIError && !(error instanceof Anthropic.EnforcedSpendLimitReachedError) && (error.status === 429 || (error.status ?? 0) >= 500)
        if (!busy || attempt === 2) throw new Failed(cost, error)
        await new Promise((resolve) => setTimeout(resolve, 1500))
      }
    }
  }

  for (let calls = 1; ; calls++) {
    const answer = await call()
    cost += costOf(answer.usage)
    if (answer.stop_reason === 'refusal') return { text: '', refused: true, cost }
    const words = plain(answer.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n'))
    if (words) text = words
    const uses = answer.content.filter((block) => block.type === 'tool_use')
    if (answer.stop_reason !== 'tool_use' || uses.length === 0) {
      if (!text) throw new Failed(cost, `nothing to show: ${answer.stop_reason}`)
      return { text: answer.stop_reason === 'max_tokens' ? `${text}…` : text, cost }
    }
    const checked = uses.map((use) => ({ id: use.id, result: check(use.name, use.input, facts) }))
    const good = checked.find(({ result }) => 'card' in result)
    // A good card is the end of it: what happens next is up to the person.
    if (good && 'card' in good.result) return { text: words, card: good.result.card, cost }
    if (calls === MAX_CALLS) throw new Failed(cost, 'no good card')
    messages.push(
      { role: 'assistant', content: answer.content },
      { role: 'user', content: checked.map(({ id, result }) => ({ type: 'tool_result', tool_use_id: id, is_error: true, content: 'problem' in result ? result.problem : '' })) },
    )
  }
}

/** What went wrong, without a word of what anyone wrote. */
function why(error: unknown): string {
  if (error instanceof Anthropic.APIError) return `${error.name} ${error.status ?? ''} ${error.requestID ?? ''} ${error.message.slice(0, 200)}`
  return error instanceof Error ? `${error.name} ${error.message.slice(0, 200)}` : String(error)
}

Deno.serve(async (request) => {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': request.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type',
    'access-control-allow-methods': 'POST',
  }
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const login = request.headers.get('authorization')
  if (request.method !== 'POST' || !login) return reply(401, { error: 'not_signed_in' })
  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) {
    console.error('ANTHROPIC_API_KEY is not set')
    return reply(503, { error: 'coach_unavailable' })
  }

  try {
    const began = Date.now()
    const { said, team_id, chat } = await request.json().catch(() => ({}))
    const messages = toMessages(said)
    if (!messages) return reply(400, { error: 'bad_message' })
    const question: string = said.at(-1).text.trim()

    const known = await database('coach_context', { p_team_id: team_id ?? null }, { apikey: publicKey, authorization: login })
    const facts = await known.json()
    if (!known.ok) return reply(known.status, { error: facts.message, code: facts.code })

    const started = await database('start_coach_message', { p_user_id: facts.user_id, p_reserve: RESERVE }, { apikey: secretKey })
    const open = await started.json()
    // The database's own answer ("coach_day_over", "coach_month_over"…): the app has the words for each.
    if (!started.ok) return reply(started.status, { error: open.message, code: open.code })

    // Without a cost, what was set aside is what it cost: better to count too much than too little.
    const finish = async (args: Record<string, unknown>) => {
      const finished = await database('finish_coach_message', { p_id: open.id, ...args }, { apikey: secretKey }).catch((error: unknown) => error)
      if (finished instanceof Response && finished.ok) return true
      console.error('finish_coach_message', finished instanceof Response ? finished.status : why(finished))
      return false
    }
    const settle = async (cost: number | null, { result, answer, card }: Kept) => {
      const all = { p_cost: cost, p_chat: UUID.test(chat) ? chat : null, p_question: question, p_answer: answer ?? null, p_card: card ? withoutIds(card) : null, p_result: result }
      // A strange letter that the database can't keep mustn't stop the cost from being written down.
      if (!(await finish(all))) await finish({ p_cost: cost })
    }

    const asked = Date.now()
    try {
      const answer = await ask(new Anthropic({ apiKey: key, baseURL: claudeUrl, maxRetries: 0 }), facts, messages)
      const answered = Date.now()
      await settle(answer.cost, { result: answer.refused ? 'refused' : 'answered', answer: answer.text, card: answer.card })
      // To know where the seconds go.
      console.log(`coach took ${asked - began} ms to start, ${answered - asked} for the AI, ${Date.now() - answered} to finish`)
      return reply(200, { text: answer.text, card: answer.card ?? null, refused: answer.refused ?? false, left: open.left })
    } catch (error) {
      const failed = error instanceof Failed ? error : new Failed(null, error)
      await settle(failed.cost, { result: 'failed' })
      console.error('coach', why(failed.cause))
      return reply(502, { error: 'coach_unavailable' })
    }
  } catch (error) {
    console.error('coach', why(error))
    return reply(502, { error: 'coach_unavailable' })
  }
})
