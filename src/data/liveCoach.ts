import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { CoachCard, Said } from '../../supabase/functions/coach/cards'
import { done, toError } from './live'

// The Coach, from the real server: supabase/functions/coach asks the AI, and the database keeps the limits.

export interface CoachAnswer {
  text: string
  card: CoachCard | null
  /** The AI's own safety checks said no. */
  refused: boolean
  /** Messages left today. */
  left: number
}

/** `chat` is the same for the whole conversation, so that the Painel shows it together. */
export async function askCoach(chat: string, said: Said[], teamId: string | null): Promise<CoachAnswer> {
  const { data, error } = await supabase.functions.invoke<CoachAnswer>('coach', { body: { chat, said, team_id: teamId }, timeout: 65_000 })
  if (error) {
    const answer = error instanceof FunctionsHttpError ? ((await (error.context as Response).json().catch(() => null)) as { error?: string; code?: string } | null) : null
    throw toError({ code: answer?.code, message: answer?.error ?? String(error) })
  }
  if (!data) throw new Error('coach returned nothing')
  return data
}

export const acceptCoach = async () => done(await supabase.rpc('accept_coach', { p_adult: true, p_knows_kept: true }))
