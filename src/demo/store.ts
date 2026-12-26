import { SAMPLE_USER_ID, seedDemo } from './seed'
import type { DemoState } from './types'

// Demo build only: the whole demo "database" lives in one localStorage entry.

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>

/** v3: the full app. Older demo data (v1, v2) is ignored and the sample team starts again. */
// The key keeps the app's old name: changing it would wipe what people already did in the demo.
export const DEMO_STORAGE_KEY = 'peladinhas-demo-v3'
const WEEK = 7 * 24 * 60 * 60 * 1000

export interface DemoStore {
  /** The current state. Treat it as read-only; change it through write(). */
  read(): DemoState
  /** Changes the state, saves it and tells every subscriber. */
  write<T>(change: (state: DemoState) => T): T
  subscribe(listener: () => void): () => void
  /** Back to the sample team, signed in as the sample player. */
  reset(): void
  now(): Date
}

function freshState(now: Date): DemoState {
  return { version: 3, anchored_at: now.toISOString(), signedInAs: SAMPLE_USER_ID, db: seedDemo(now) }
}

/**
 * Keeps the sample data current: for every full week since it was set up, every date moves a
 * week later, so the "next game" is never in the past. Weekdays and times don't change.
 */
export function rollForward(state: DemoState, now: Date): boolean {
  const weeks = Math.floor((now.getTime() - new Date(state.anchored_at).getTime()) / WEEK)
  if (weeks < 1) return false
  const shift = (value: string) => new Date(new Date(value).getTime() + weeks * WEEK).toISOString()
  const { db } = state
  for (const e of db.events) {
    e.starts_at = shift(e.starts_at)
    e.ends_at = shift(e.ends_at)
    e.rsvp_deadline = shift(e.rsvp_deadline)
  }
  for (const p of db.polls) {
    p.closes_at = shift(p.closes_at)
    p.created_at = shift(p.created_at)
  }
  for (const x of db.expenses) x.created_at = shift(x.created_at)
  for (const p of db.plan_payments ?? []) p.paid_at = shift(p.paid_at)
  for (const t of db.teams) t.trial_ends_at = shift(t.trial_ends_at)
  state.anchored_at = shift(state.anchored_at)
  return true
}

export function createDemoStore(storage: DemoStorage, clock: () => Date = () => new Date()): DemoStore {
  const listeners = new Set<() => void>()
  let state: DemoState | null = null

  function save() {
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state))
  }

  function load(): DemoState {
    if (state) return state
    const raw = storage.getItem(DEMO_STORAGE_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DemoState
        if (parsed?.version === 3 && parsed.db) state = parsed
      } catch {
        // Unreadable: start again below.
      }
    }
    if (!state) {
      state = freshState(clock())
      save()
    } else if (rollForward(state, clock())) {
      save()
    }
    return state
  }

  function notify() {
    for (const listener of listeners) listener()
  }

  return {
    read: load,
    write(change) {
      const result = change(load())
      save()
      notify()
      return result
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    reset() {
      state = freshState(clock())
      save()
      notify()
    },
    now: clock,
  }
}

let instance: DemoStore | null = null

/** The demo store for this browser. Created on first use, so importing this file has no side effects. */
export function getDemoStore(): DemoStore {
  instance ??= createDemoStore(window.localStorage)
  return instance
}
