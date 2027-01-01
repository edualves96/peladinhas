import { useSyncExternalStore } from 'react'
import { askCoach } from '@/data/liveCoach'
import { type CoachCard, MAX_SAID, type Outcome, type Said } from '../../../supabase/functions/coach/cards'

// The conversation with The Coach. Only in memory: it's gone when the app closes, and nothing of it is saved on the device.
// It's here and not in the panel, so that an answer still arrives if the panel is closed meanwhile.

/** What a card became, to open it. */
export interface Made {
  kind: CoachCard['kind']
  id: string
}

export type Item = { id: number; text: string } & (
  | { from: 'me' }
  | { from: 'coach'; card?: CoachCard; outcome?: Outcome; made?: Made; saving?: boolean; error?: unknown }
)

interface Chat {
  userId: string | null
  items: readonly Item[]
  waiting: boolean
  /** Why the last message has no answer. */
  error: unknown
}

const EMPTY: Chat = { userId: null, items: [], waiting: false, error: null }
let chat = EMPTY
let lastId = 0
const listeners = new Set<() => void>()

function set(next: Chat) {
  chat = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useChat = (userId: string) => useSyncExternalStore(subscribe, () => (chat.userId === userId ? chat : EMPTY))

/** Starts over, or forgets it all when they sign out. An answer still on its way is dropped. */
export const forget = () => set(EMPTY)

/** Changes one of its answers: what became of the card. */
export const change = (id: number, more: Partial<Extract<Item, { from: 'coach' }>>) => set({ ...chat, items: chat.items.map((item) => (item.id === id && item.from === 'coach' ? { ...item, ...more } : item)) })

/** Said by the app itself, without asking the AI. */
export const answer = (text: string) => set({ ...chat, items: [...chat.items, { id: ++lastId, from: 'coach', text }] })

const toSaid = (item: Item): Said => (item.from === 'me' ? { from: 'me', text: item.text } : { from: 'coach', text: item.text, card: item.card, outcome: item.outcome })

/** Asks. Without `text`, asks again after something failed. */
export async function send({ userId, teamId, text, refused, onLeft }: { userId: string; teamId: string | null; text?: string; refused: string; onLeft: (left: number) => void }) {
  const mine = chat.userId === userId ? chat : { ...EMPTY, userId }
  if (mine.waiting) return
  const asked: Chat = { userId, items: text ? [...mine.items, { id: ++lastId, from: 'me', text }] : mine.items, waiting: true, error: null }
  set(asked)
  // Still the same conversation, whatever happened to its cards meanwhile.
  const mark = asked.items[0]?.id
  const same = () => chat.userId === userId && chat.items[0]?.id === mark
  try {
    const reply = await askCoach(asked.items.slice(-MAX_SAID).map(toSaid), teamId)
    onLeft(reply.left)
    if (!same()) return
    set({ ...chat, waiting: false, items: [...chat.items, { id: ++lastId, from: 'coach', text: reply.refused ? refused : reply.text, ...(reply.card && { card: reply.card, outcome: 'open' as const }) }] })
  } catch (error) {
    if (same()) set({ ...chat, waiting: false, error })
  }
}
