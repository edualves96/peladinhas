// The free draw on /sorteio-de-equipas. site/plugin.ts puts this inside the page. Nothing leaves the browser.

import { drawTeams } from '../../src/data/balance'
import { MOST_PLAYERS, readNames, teamName, teamsText, type Name } from './names'

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const names = get<HTMLTextAreaElement>('nomes')
const levelsBox = get<HTMLDetailsElement>('niveis')
const error = get('erro')
const result = get('resultado')

/** The levels and the goalkeepers marked by hand. By name, so that they stay when the list changes. */
const levels = new Map<string, number>()
const keepers = new Map<string, boolean>()
/** Two players called João are João 1 and João 2. */
const keysOf = (players: Name[]) => players.map((x, i) => `${x.name.toLowerCase()} ${players.slice(0, i + 1).filter((y) => y.name.toLowerCase() === x.name.toLowerCase()).length}`)

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

function showPlayers() {
  const players = readNames(names.value)
  const keys = keysOf(players)
  get('quantos').textContent = players.length === 0 ? '' : players.length === MOST_PLAYERS ? `${MOST_PLAYERS} jogadores, o máximo` : players.length === 1 ? '1 jogador' : `${players.length} jogadores`
  levelsBox.hidden = players.length < 2
  if (!levelsBox.open) return
  get('jogadores').replaceChildren(
    ...players.map((player, i) => {
      const key = keys[i]!
      const row = element('li')
      const level = element('select')
      level.setAttribute('aria-label', `Nível de ${player.name}`)
      for (let n = 1; n <= 5; n++) level.add(new Option(String(n), String(n), n === 3, n === (levels.get(key) ?? 3)))
      level.addEventListener('change', () => levels.set(key, Number(level.value)))
      const keeper = element('label')
      const box = element('input')
      box.type = 'checkbox'
      box.checked = keepers.get(key) ?? player.isGoalkeeper
      box.setAttribute('aria-label', `${player.name} é guarda-redes`)
      box.addEventListener('change', () => keepers.set(key, box.checked))
      keeper.append(box, 'GR')
      row.append(element('span', player.name, 'who'), keeper, level)
      return row
    }),
  )
}

function draw() {
  const count = Number(document.querySelector<HTMLInputElement>('input[name=equipas]:checked')!.value)
  const list = readNames(names.value)
  const keys = keysOf(list)
  const players = list.map((x, i) => ({ name: x.name, isGoalkeeper: keepers.get(keys[i]!) ?? x.isGoalkeeper }))
  const enough = players.length >= count
  error.hidden = enough
  if (!enough) {
    error.textContent = `Escreve pelo menos ${count} nomes para fazer ${count} equipas.`
    result.hidden = true
    names.focus()
    return
  }
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!
  // The line is the id: two players can have the same name.
  const teams = drawTeams(
    players.map((x, i) => ({ id: String(i), score: (levels.get(keys[i]!) ?? 3) * 2, isGoalkeeper: x.isGoalkeeper })),
    count,
    seed,
  ).map((team) =>
    team
      .map((x) => Number(x.id))
      // In the order they were written, with the goalkeeper on top: the order must not say who's stronger.
      .sort((a, b) => Number(players[b]!.isGoalkeeper) - Number(players[a]!.isGoalkeeper) || a - b)
      .map((i) => players[i]!),
  )
  get('lista').replaceChildren(
    ...teams.map((team, i) => {
      const card = element('section')
      const people = element('ul')
      people.append(
        ...team.map((x) => {
          const row = element('li', x.name)
          if (x.isGoalkeeper) row.append(' ', element('small', 'GR'))
          return row
        }),
      )
      card.append(element('h3', teamName(i, count)), people)
      return card
    }),
  )
  const text = teamsText(teams)
  get<HTMLAnchorElement>('whatsapp').href = `https://wa.me/?text=${encodeURIComponent(text)}`
  get('copiar').textContent = 'Copiar'
  get('copiar').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text)
      get('copiar').textContent = 'Copiado'
    } catch {
      get('copiar').textContent = 'Não deu para copiar'
    }
  }
  result.hidden = false
}

names.addEventListener('input', () => {
  error.hidden = true
  showPlayers()
})
levelsBox.addEventListener('toggle', showPlayers)
get('sorteio').addEventListener('submit', (event) => {
  event.preventDefault()
  draw()
  if (!result.hidden) get('equipas').focus()
})
get('outra').addEventListener('click', draw)
// A browser that goes back to the page fills the list in again.
showPlayers()
