// The list of players, from what someone types or pastes. Most lists come from WhatsApp: numbers, dashes, ticks, a title.

export interface Name {
  name: string
  isGoalkeeper: boolean
}

export const MOST_PLAYERS = 40
const GOALKEEPER = /\s*(?:[([]\s*(?:gr|g\.r\.|guarda[- ]?redes|redes)\s*[)\]]|[-–]\s*(?:gr|guarda[- ]?redes)$|🧤)/iu

/** "1. ", "2) ", "- ", "✅ ", "*" */
const START = /^(?:[\s\p{P}\p{S}\p{Cf}]|\ufe0f)*(?:\d{1,2}\s*[.)ºª:\-–]+|\d{1,2}(?=\s))?(?:[\s\p{P}\p{S}\p{Cf}]|\ufe0f)*/u
/** " ✅", "*". Not every sign: "Rui M." keeps its dot. */
const END = /(?:[\s*_~\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Cf}]|\ufe0f)+$/u

export function readNames(text: string): Name[] {
  const lines = text.split(/\r?\n/)
  // One line with commas is a list too.
  const items = lines.filter((x) => x.trim()).length === 1 ? text.split(/[,;]/) : lines
  return items
    .filter((line) => !/:\s*$/.test(line)) // "Quinta às 21h:"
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
