import { describe, expect, it } from 'vitest'
import { authErrorKey } from './authErrors'

describe('authErrorKey', () => {
  it('maps rate limits to "too many"', () => {
    expect(authErrorKey({ status: 429, code: undefined })).toBe('login.tooMany')
    expect(authErrorKey({ status: 400, code: 'over_email_send_rate_limit' })).toBe('login.tooMany')
  })

  it('maps a wrong or expired code to "invalid code"', () => {
    expect(authErrorKey({ status: 403, code: 'otp_expired' })).toBe('login.invalidCode')
  })

  it('falls back to a generic message', () => {
    expect(authErrorKey({ status: 500, code: 'unexpected_failure' })).toBe('login.genericError')
  })
})
