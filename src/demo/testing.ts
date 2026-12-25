import type { DemoApi } from './api'
import type { DemoStorage } from './store'

/** An in-memory stand-in for localStorage, for tests. */
export function memoryStorage(): DemoStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

/** The game Início opens with. */
export async function nextGame(api: DemoApi) {
  const game = (await api.getGames()).games.find((g) => g.kind === 'game' && !g.cancelled)
  if (!game) throw new Error('expected a game')
  return game
}
