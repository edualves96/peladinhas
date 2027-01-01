// A pretend Claude for this computer (npm run pretend-claude), so that The Coach can be tried without an account, a key
// or a cent. It doesn't think: it looks for a word ("torneio", "treino", "sondagem", "dividir"…) and answers what's written
// below. It refuses what the real one would, as far as its docs say, but it isn't the real one: real answers have to be
// tried with a real key.
//
// For tests: POST /next with a list of answers to give first, GET /seen for what it was sent.

import { createServer } from 'node:http'

const PORT = 8897
/** Answers to give before its own: { text, tool: [name, input], stop, status, error, wait } */
let next = []
let seen = []
/** The thinking it gave out, which has to come back exactly as it went. */
const signatures = new Map()
let count = 0
/** Like the real one, the second time it sees the same beginning is cheaper. */
const kept = new Set()

const KNOWN = ['model', 'max_tokens', 'output_config', 'system', 'tools', 'tool_choice', 'messages']
const tokens = (value) => Math.ceil(JSON.stringify(value).length / 3)

function whatIsWrong(headers, body) {
  // The official library sends the key like this since the API's version of 2026-10-21.
  if (headers.authorization !== 'Bearer pretend') return [401, 'authentication_error', 'invalid key']
  const bad = (message) => [400, 'invalid_request_error', message]
  if (!headers['anthropic-version']) return bad('anthropic-version: header is required')
  const unknown = Object.keys(body).find((name) => !KNOWN.includes(name))
  if (unknown) return bad(`${unknown}: Extra inputs are not permitted`)
  if (body.model !== 'claude-haiku-5-5') return [404, 'not_found_error', `model: ${body.model}`]
  if (!Number.isInteger(body.max_tokens) || body.max_tokens < 1) return bad('max_tokens: Input should be greater than or equal to 1')
  if (!['low', 'medium', 'high', 'xhigh', 'max', undefined].includes(body.output_config?.effort)) return bad('output_config.effort: unknown')
  for (const tool of body.tools ?? []) {
    const { properties, required, additionalProperties } = tool.input_schema
    if (tool.strict && (additionalProperties !== false || Object.keys(properties).some((name) => !required.includes(name)))) return bad(`tools.${tool.name}: strict schema`)
  }
  const { messages } = body
  if (!Array.isArray(messages) || messages.length === 0) return bad('messages: at least one message is required')
  if (messages[0].role !== 'user') return bad('messages: first message must use the "user" role')
  if (messages.at(-1).role !== 'user') return bad('This model does not support assistant message prefill. The conversation must end with a user message.')
  for (const [i, { role, content }] of messages.entries()) {
    if (content.length === 0) return bad(`messages.${i}: content must be non-empty`)
    const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content
    if (blocks.some((b) => b.type === 'text' && !b.text.trim())) return bad(`messages.${i}: text content blocks must be non-empty`)
    for (const b of blocks) if (b.type === 'thinking' && signatures.get(b.signature) !== b.thinking) return bad(`messages.${i}: thinking blocks cannot be modified`)
    const before = typeof messages[i - 1]?.content === 'string' ? [] : (messages[i - 1]?.content ?? [])
    const uses = role === 'user' ? before.filter((b) => b.type === 'tool_use').map((b) => b.id) : []
    const results = blocks.filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id)
    if (uses.some((id) => !results.includes(id))) return bad(`messages.${i}: tool_use ids were found without tool_result blocks immediately after`)
    if (results.some((id) => !uses.includes(id))) return bad(`messages.${i}: unexpected tool_use_id found in tool_result blocks`)
  }
  return null
}

/** The day after the word in the list of days it gets: "quinta-feira 2027-01-07". */
function nextDay(facts, words) {
  const name = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'].find((day) => words.includes(day)) ?? 'quinta'
  return new RegExp(`${name}\\S* (\\d{4}-\\d\\d-\\d\\d)[,.]`).exec(facts)?.[1]
}

function ownAnswer(body) {
  const last = body.messages.at(-1).content
  if (typeof last !== 'string') return { text: `Preciso de mais uma coisa. ${last[0].content}` }
  // Its own words come after the app's notes.
  const words = last.split('\n\n').at(-1).toLowerCase()
  const facts = body.system.at(-1).text
  if (words.includes('como')) return { text: 'É simples:\n1. Abre «Equipa».\n2. Toca em «Copiar link».\n3. Manda o link a quem queres convidar.' }
  if (words.includes('torneio')) {
    if (!words.includes('liga')) return { text: 'Boa! Diz-me três coisas: o nome do torneio, onde se joga e em que dia começa. E preferes liga, eliminatórias ou grupos?' }
    return { text: 'Aqui está. Confirma se está tudo certo.', tool: ['prepare_tournament', { name: 'Taça de Inverno', venue: 'Pavilhão Pousos', address: null, first_day: nextDay(facts, 'sábado'), format: 'league', teams: 12 }] }
  }
  if (words.includes('sondagem')) return { text: '', tool: ['prepare_poll', { team: 'E1', question: 'Jantar depois do jogo?', options: ['Sim', 'Não', 'Só bebidas'], closes_in_days: 2 }] }
  if (words.includes('dividir') || words.includes('paguei')) return { text: 'Aqui estão as contas.', tool: ['prepare_cost', { game: 'J1', total_euros: Number(/(\d+) ?(€|euros)/.exec(words)?.[1]) || null }] }
  if (words.includes('treino') || words.includes('jogo'))
    return {
      text: 'Está pronto a marcar.',
      tool: ['prepare_game', { team: 'E1', kind: words.includes('treino') ? 'training' : 'game', date: nextDay(facts, words), time: /(\d\d):?h?(\d\d)?/.exec(words)?.[1]?.concat(':00') ?? '21:00', weekly: words.includes('todas'), venue: words.includes('campo novo') ? 'Campo Novo' : null, address: null, duration_minutes: null, min_players: null, price_euros: null, answer_hours_before: null }],
    }
  return { text: 'Olá! Sou o Claude a fingir deste computador. Escreve «torneio», «jogo», «treino», «sondagem» ou «dividir».' }
}

function toMessage(answer, body) {
  const start = JSON.stringify([body.tools, body.system[0]])
  const again = kept.has(start)
  kept.add(start)
  const content = []
  const signature = `pretend-${++count}`
  signatures.set(signature, '')
  content.push({ type: 'thinking', thinking: '', signature })
  if (answer.text) content.push({ type: 'text', text: answer.text, citations: null })
  if (answer.tool) content.push({ type: 'tool_use', id: `toolu_${count}`, name: answer.tool[0], input: answer.tool[1], caller: { type: 'direct' } })
  const beginning = Math.ceil(start.length / 3)
  return {
    id: `msg_${count}`, type: 'message', role: 'assistant', model: body.model, content,
    stop_reason: answer.stop ?? (answer.tool ? 'tool_use' : 'end_turn'), stop_sequence: null,
    usage: { input_tokens: tokens([body.system.slice(1), body.messages]), cache_creation_input_tokens: again ? 0 : beginning, cache_read_input_tokens: again ? beginning : 0, output_tokens: tokens(content) + 100 },
  }
}

createServer(async (request, response) => {
  let raw = ''
  for await (const chunk of request) raw += chunk
  const send = (status, body) => response.writeHead(status, { 'content-type': 'application/json', 'request-id': `req_${count}` }).end(JSON.stringify(body))
  if (request.url === '/next') return send(200, { next: (next = JSON.parse(raw)).length })
  if (request.url === '/seen') {
    send(200, seen)
    seen = []
    return
  }
  if (request.method !== 'POST' || request.url !== '/v1/messages') return send(404, { type: 'error', error: { type: 'not_found_error', message: 'Not found' } })
  const body = JSON.parse(raw)
  seen = [...seen.slice(-20), body]
  const wrong = whatIsWrong(request.headers, body)
  if (wrong) {
    console.log('refused:', wrong[2])
    return send(wrong[0], { type: 'error', error: { type: wrong[1], message: wrong[2] } })
  }
  const answer = next.shift() ?? ownAnswer(body)
  await new Promise((resolve) => setTimeout(resolve, answer.wait ?? 600))
  if (answer.status) return send(answer.status, { type: 'error', error: { type: answer.error ?? 'api_error', message: 'pretend error', ...(answer.code && { details: { error_code: answer.code } }) } })
  send(200, toMessage(answer, body))
}).listen(PORT, () => console.log(`Pretend Claude on http://localhost:${PORT}`))
