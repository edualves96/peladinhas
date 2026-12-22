import type { DemoStorage } from './store'

/** An in-memory stand-in for localStorage, for tests. */
export function memoryStorage(): DemoStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}
