import { useRouterState } from '@tanstack/react-router'

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set on a poll's screens when they were opened from Equipa. */
    from?: 'team'
  }
}

/**
 * Polls show on Início and on Equipa, and "back" returns to the one they were opened from.
 * It's kept in the browser's history: a reload keeps it, and a shared link or an alert has none (Início).
 */
export const usePollsFrom = () => useRouterState({ select: (s) => s.location.state.from })
