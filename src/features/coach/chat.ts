import { useSyncExternalStore } from 'react'
import type { CoachCard, Outcome } from '../../../supabase/functions/coach/cards'

// The conversation with The Coach. Only in memory: it's gone when the app closes, and nothing of it is saved on the device.
// It's here and not in the panel, so that an answer still arrives if the panel is closed meanwhile.

/** What a card became, to open it. */
export interface Made {
  kind: CoachCard['kind']
  id: string
}

export type Item = { id: number; text: string } & (
  | { from: 'me' }
  /** `since`: when it got here, by performance.now(). It's written out from then on. */
  | { from: 'coach'; since: number; card?: CoachCard; outcome?: Outcome; made?: Made; saving?: boolean; error?: unknown }
)

export interface Chat {
  /** Made up here. Empty before the first message. */
  id: string
  userId: string | null
  items: readonly Item[]
  waiting: boolean
  /** Why the last message has no answer. */
  error: unknown
}

export const EMPTY: Chat = { id: '', userId: null, items: [], waiting: false, error: null }
let chat = EMPTY
let lastId = 0
export const newId = () => ++lastId
const listeners = new Set<() => void>()

export const getChat = () => chat
export function setChat(next: Chat) {
  chat = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useChat = (userId: string) => useSyncExternalStore(subscribe, () => (chat.userId === userId ? chat : EMPTY))

/** Starts over, or forgets it all when they sign out. An answer still on its way is dropped. */
export const forget = () => setChat(EMPTY)

/** Changes one of its answers: what became of the card. */
export const change = (id: number, more: Partial<Extract<Item, { from: 'coach' }>>) => setChat({ ...chat, items: chat.items.map((item) => (item.id === id && item.from === 'coach' ? { ...item, ...more } : item)) })

/** Said by the app itself, without asking the AI. */
export const answer = (text: string) => setChat({ ...chat, items: [...chat.items, { id: newId(), from: 'coach', since: performance.now(), text }] })
