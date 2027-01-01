import { askCoach } from '@/data/liveCoach'
import { MAX_SAID, type Said } from '../../../supabase/functions/coach/cards'
import { type Chat, EMPTY, getChat, type Item, newId, setChat } from './chat'

// Apart from the conversation itself, so that it's only downloaded when The Coach opens.

const toSaid = (item: Item): Said => (item.from === 'me' ? { from: 'me', text: item.text } : { from: 'coach', text: item.text, card: item.card, outcome: item.outcome })

/** Asks. Without `text`, asks again after something failed. */
export async function send({ userId, teamId, text, refused, onLeft }: { userId: string; teamId: string | null; text?: string; refused: string; onLeft: (left: number) => void }) {
  const mine = getChat().userId === userId ? getChat() : { ...EMPTY, id: crypto.randomUUID(), userId }
  if (mine.waiting) return
  const asked: Chat = { id: mine.id, userId, items: text ? [...mine.items, { id: newId(), from: 'me', text }] : mine.items, waiting: true, error: null }
  setChat(asked)
  // Still the same conversation, whatever happened to its cards meanwhile.
  const same = () => getChat().id === asked.id
  try {
    const reply = await askCoach(asked.id, asked.items.slice(-MAX_SAID).map(toSaid), teamId)
    onLeft(reply.left)
    if (!same()) return
    setChat({ ...getChat(), waiting: false, items: [...getChat().items, { id: newId(), from: 'coach', since: performance.now(), text: reply.refused ? refused : reply.text, ...(reply.card && { card: reply.card, outcome: 'open' as const }) }] })
  } catch (error) {
    if (same()) setChat({ ...getChat(), waiting: false, error })
  }
}
