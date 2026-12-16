import type { AuthError } from '@supabase/supabase-js'

export type AuthErrorKey = 'login.tooMany' | 'login.invalidCode' | 'login.genericError'

/** Maps a Supabase auth error to the message key we show. */
export function authErrorKey(error: Pick<AuthError, 'status' | 'code'>): AuthErrorKey {
  if (error.status === 429 || error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') {
    return 'login.tooMany'
  }
  if (error.code === 'otp_expired' || error.code === 'otp_disabled' || error.status === 403) {
    return 'login.invalidCode'
  }
  return 'login.genericError'
}
