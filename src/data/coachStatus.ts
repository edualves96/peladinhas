import { supabase } from '@/lib/supabase'
import { must } from './live'

export interface CoachStatus {
  /** Off for everyone, or for now only for whoever runs the app. */
  on: boolean
  /** They know it's an AI, and said they're 18 or older. */
  accepted: boolean
  /** Messages left today. */
  left: number
}

/** On its own because everyone's app asks this. The rest (liveCoach.ts) is only downloaded when it opens. */
export async function getCoachStatus(): Promise<CoachStatus> {
  const status = must(await supabase.rpc('coach_status')) as Partial<CoachStatus>
  return { on: status.on ?? false, accepted: status.accepted ?? false, left: status.left ?? 0 }
}
