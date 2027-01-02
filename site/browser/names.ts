// The list of players, from what someone types or pastes. Most lists come from WhatsApp: numbers, dashes, ticks, a title.

export interface Name {
  name: string
  isGoalkeeper: boolean
}

export const MOST_PLAYERS = 40
const GOALKEEPER = /\s*(?:^[\s*_]*(?:gr|guarda[- ]?redes)\s*:|[([]\s*(?:gr|g\.r\.|guarda[- ]?redes|redes)\s*[)\]]|[-–]\s*(?:gr|guarda[- ]?redes)$|🧤)/iu

/** "1. ", "2) ", "1️⃣ ", "- ", "✅ ", "*" */
const START = /^(?:[\s\p{P}\p{S}\p{Cf}]|\ufe0f)*(?:(?:\d\ufe0f?\u20e3)+|\d{1,2}\s*[.)ºª:\-–]+|\d{1,2}(?=\s))?(?:[\s\p{P}\p{S}\p{Cf}]|\ufe0f)*/u
/** " ✅", "*". Not every sign: "Rui M." keeps its dot. */
const END = /(?:[\s*_~\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Cf}]|\ufe0f)+$/u

// Titles aren't players. When in doubt the line stays: a title too many is easy to see, a player missing isn't.
const set = (words: string) => new Set(words.split(' '))
const DAYS = set('segunda terca quarta quinta sexta sabado domingo hoje amanha')
const GAME = set('jogo jogos futebol futebolada futsal pelada peladas peladinha peladinhas treino convocatoria')
/** "Pavilhão Municipal", "Hora: 21h". Only with more words after. */
const ABOUT = set('pavilhao campo polidesportivo complexo ringue estadio local morada dia data hora horas preco valor equipas lista')
const SMALL = set('a as o os e de da do das dos no na em para com ate dia feira h horas seg ter qua qui sex sab dom jan fev mar abr mai jun jul ago set out nov dez janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro')
const NUMBER = /^\d+(?:h(?:oras|rs)?\d*m?|[aªº])?$/
const TIME = /\d\s*h(?:oras|rs)?(?!\p{L})|\d:\d\d|\d\/\d/iu
const SECTIONS = set('jogadores confirmados convocados inscritos presencas titulares suplentes reservas guarda-redes gr coletes sem-coletes equipa equipa-a equipa-b equipa-c equipa-d')

/** What comes after other names: there, what's above 1 isn't a title. */
const SECOND = set('suplentes reservas sem-coletes equipa-b equipa-2')

/** "Sáb. às 21h" is sab, as and 21h. */
const wordsOf = (line: string) => line.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** "Suplentes", "Confirmados (8)", "Equipa 2" */
const isSection = (line: string) => SECTIONS.has(wordsOf(line).filter((x) => !/^\d+$/.test(x)).join('-'))

/** Never a player, wherever it is: "Vão:", a link, "Suplentes". */
const isNobody = (line: string) => /:\s*$/.test(line) || /https?:\/\//i.test(line) || isSection(line)

/** "Quinta 21h", "Futebol 07/01", "Jogo no Inatel". Not "Domingos", "Rui Quinta" or "Zé 21h30", who comes later. */
function isTitle(line: string) {
  const words = wordsOf(line)
  const [first = ''] = words
  const more = words.length > 1
  if (more && (GAME.has(first) || ABOUT.has(first) || (DAYS.has(first) && TIME.test(line)))) return true
  const says = TIME.test(line) || words.some((x) => DAYS.has(x) || GAME.has(x))
  return says && words.every((x) => DAYS.has(x) || GAME.has(x) || SMALL.has(x) || NUMBER.test(x))
}

const isNumber = (line: string | undefined, n: number) => new RegExp(`^[^\\p{L}\\p{N}]*0?${n}(?:\\s*[.)ºª:\\-–]|\\ufe0f?\\u20e3|\\s|$)`, 'u').test(line ?? '')

function withoutTitles(lines: string[]) {
  // In a list with numbers, what's above 1 is the title. Except the goalkeepers, who sometimes come first.
  const start = lines.findIndex((line, i) => isNumber(line, 1) && isNumber(lines[i + 1], 2))
  const one = lines.slice(0, Math.max(start, 0)).some((line) => SECOND.has(wordsOf(line).join('-'))) ? -1 : start
  const keepers = lines.findIndex((line) => ['guarda-redes', 'gr'].includes(wordsOf(line).join('-')))
  // In the others, only the lines before the first name.
  const firstName = one < 0 ? lines.findIndex((line) => wordsOf(line).length > 0 && !isNobody(line) && !isTitle(line)) : one
  return lines.filter((line, i) => {
    if (isNobody(line) || firstName < 0) return false
    return i >= firstName || (one >= 0 && (GOALKEEPER.test(line) || (keepers >= 0 && i > keepers)))
  })
}

/** "Quinta 21h: João, Rui, Zé" */
function splitLine(line: string) {
  const [, title = '', rest = ''] = /^([^,;]*?):\s+(.*)$/.exec(line.trim()) ?? []
  return (isTitle(title) || isSection(title) ? rest : line).split(/[,;]/)
}

export function readNames(text: string): Name[] {
  const lines = text.split(/\r?\n/).filter((x) => x.trim())
  // One line with commas is a list too, also below a title.
  const some = withoutTitles(lines.length === 1 ? splitLine(lines[0]!) : lines)
  return (some.length === 1 ? withoutTitles(splitLine(some[0]!)) : some)
    .map((line) => {
      const isGoalkeeper = GOALKEEPER.test(line)
      const name = line.normalize('NFC').replace(GOALKEEPER, ' ').replace(START, '').replace(END, '').replace(/\s+/g, ' ')
      return { name: [...name].slice(0, 30).join('').trim(), isGoalkeeper }
    })
    .filter((x) => /[\p{L}\p{N}]/u.test(x.name))
    .slice(0, MOST_PLAYERS)
}

export const teamName = (index: number, count: number) => (count === 2 ? (index === 0 ? 'Coletes' : 'Sem coletes') : `Equipa ${index + 1}`)

/** What goes to WhatsApp. Without the levels: nobody needs to read what the others think of them. */
export const teamsText = (teams: Name[][]) =>
  ['Equipas para o jogo ⚽', ...teams.map((team, i) => [teamName(i, teams.length), ...team.map((x) => `- ${x.name}${x.isGoalkeeper ? ' (GR)' : ''}`)].join('\n')), 'Feito em https://5aside.site/sorteio-de-equipas'].join('\n\n')
