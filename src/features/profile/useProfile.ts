import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { saveEmailAlerts } from '@/data/notifications'
import type { Database } from '@/lib/database.types'
import type { Position } from '@/lib/positions'
import { supabase } from '@/lib/supabase'

export type Profile = Database['public']['Tables']['profiles']['Row']

const profileKey = (userId: string) => ['profile', userId] as const

export function useProfile(userId: string) {
  return useQuery({
    queryKey: profileKey(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      if (error) throw error
      return data
    },
  })
}

export function useSaveProfile(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { displayName: string; position: Position | null }) => {
      const { data, error } = await supabase
        .from('profiles')
        .upsert({ id: userId, display_name: input.displayName.trim(), position: input.position })
        .select('*')
        .single()
      if (error) throw error
      return data
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey(userId), profile)
      // The name also appears in the team's list.
      void queryClient.invalidateQueries({ queryKey: ['app'] })
    },
  })
}

/** Emails for when notifications aren't on. */
export function useEmailAlerts(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (on: boolean) => saveEmailAlerts(userId, on),
    onSuccess: (_, on) => queryClient.setQueryData<Profile>(profileKey(userId), (old) => old && { ...old, email_alerts: on }),
  })
}
