import { describe, expect, it } from 'vitest'
import { dateValue, everyWeekday, longDate, relativeDay, time } from './format'

// Whatever the time zone of the phone (or of the computer running this), games are in Portugal time.
describe('dates in Portugal', () => {
  it('are an hour ahead of UTC in summer and the same in winter', () => {
    expect(time('2026-12-24T21:00:00Z')).toBe('21:00')
    expect(time('2027-07-01T20:00:00Z')).toBe('21:00')
  })

  it('change day at midnight in Portugal', () => {
    expect(longDate('2027-06-30T23:30:00Z')).toBe('Quinta, 1 jul')
    expect(dateValue('2027-06-30T23:30:00Z')).toBe('2027-07-01')
    expect(time('2026-12-24T00:05:00Z')).toBe('00:05')
    expect(everyWeekday('2026-12-24T21:00:00Z')).toBe('todas as quintas')
  })

  it('say today and tomorrow, also in the week the clocks change', () => {
    const saturday = new Date('2027-03-27T23:30:00Z')
    expect(relativeDay('2027-03-27T10:00:00Z', saturday)).toBe('hoje')
    expect(relativeDay('2027-03-28T22:30:00Z', saturday)).toBe('amanhã')
    expect(relativeDay('2027-03-28T23:30:00Z', saturday)).toBe('seg 29 mar')
  })
})
