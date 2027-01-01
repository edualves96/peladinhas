import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router'

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The Coach is open over this screen. */
    coach?: true
  }
}

/** It's kept in the browser's history, so that a phone's back button closes it. */
export const useIsCoachOpen = () => useRouterState({ select: (s) => s.location.state.coach === true })

export function useOpenCoach() {
  const navigate = useNavigate()
  return () => void navigate({ to: '.', search: true, hash: true, state: (state) => ({ ...state, coach: true }), resetScroll: false })
}

export function useCloseCoach() {
  const router = useRouter()
  return () => router.history.back()
}
