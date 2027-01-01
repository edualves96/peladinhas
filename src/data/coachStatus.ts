import { supabase } from '@/lib/supabase'
import { must } from './live'

export interface CoachStatus {
  /** Off for everyone, or for now only for whoever runs the app. */
  on: boolean
  /** They know it's an AI and that the conversations are kept, and said they're 18 or older. */
  accepted: boolean
  /** They said yes before, when nothing was kept. */
  changed: boolean
  /** Messages left today. */
  left: number
}

/** On its own because everyone's app asks this. The rest (liveCoach.ts) is only downloaded when it opens. */
export async function getCoachStatus(): Promise<CoachStatus> {
  const status = must(await supabase.rpc('coach_status')) as { on: boolean; accepted?: boolean; knows_kept?: boolean; left?: number }
  const { on, accepted = false, knows_kept = false, left = 0 } = status
  return { on, accepted: accepted && knows_kept, changed: accepted && !knows_kept, left }
}
