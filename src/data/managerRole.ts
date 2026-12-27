import { supabase } from '@/lib/supabase'
import { done } from './live'
import type { ManagerRole } from './managers'

/** On its own because everyone's app asks this. The rest (liveManagers.ts) is only downloaded with the dashboard. */
export async function getManagerRole(): Promise<ManagerRole | null> {
  const result = await supabase.rpc('my_manager_role')
  done(result)
  return result.data as ManagerRole | null
}
