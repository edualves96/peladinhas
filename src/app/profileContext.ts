import { createContext, useContext } from 'react'
import type { Profile } from '@/features/profile/useProfile'

export const ProfileContext = createContext<Profile | null>(null)

/** The signed-in player's profile. Only usable on screens behind login + profile setup. */
export function useCurrentProfile(): Profile {
  const profile = useContext(ProfileContext)
  if (!profile) throw new Error('useCurrentProfile must be used on a signed-in screen')
  return profile
}
