import { describe, expect, it } from 'vitest'
import { addMonths, daysLeft, isGamePaused, newMonths, planCents, planState, type TeamPlanVM } from './plan'

const plan = (change: Partial<TeamPlanVM> = {}): TeamPlanVM => ({
  team: { id: 't', name: 'Quintas FC' }, isAdmin: true, on: true, free: false, online: true, launchDay: null, onTrial: false, lastDay: '2027-02-16',
  packs: 0, places: 15, members: 12, packMonths: 1, packsAhead: 0, payments: [], request: null, ...change,
})
const at = (time: string) => new Date(time)

describe('planState', () => {
  it('has 3 more days after the last one, and then the pause', () => {
    expect(planState(plan({ onTrial: true }), at('2027-02-16T12:00:00Z'))).toBe('trial')
    expect(planState(plan(), at('2027-02-16T23:59:00Z'))).toBe('paid')
    expect(planState(plan(), at('2027-02-17T00:00:00Z'))).toBe('ended')
    expect(planState(plan(), at('2027-02-19T23:59:00Z'))).toBe('ended')
    expect(planState(plan(), at('2027-02-20T00:00:00Z'))).toBe('paused')
  })
  it('counts days as in Portugal, which in summer start an hour before UTC ones', () => {
    expect(planState(plan({ lastDay: '2027-07-31' }), at('2027-07-31T22:59:00Z'))).toBe('paid')
    expect(planState(plan({ lastDay: '2027-07-31' }), at('2027-07-31T23:00:00Z'))).toBe('ended')
  })
  it('never pauses a team that pays nothing, and pauses one that never had a day', () => {
    const later = at('2030-01-01T12:00:00Z')
    expect(planState(plan({ on: false }), later)).toBe('off')
    expect(planState(plan({ on: false, free: true }), later)).toBe('free')
    expect(planState(plan({ lastDay: null }), at('2027-01-01T12:00:00Z'))).toBe('paused')
  })
})

describe('isGamePaused', () => {
  const now = at('2027-02-25T12:00:00Z')
  it('leaves games from before the pause alone', () => {
    expect(isGamePaused(plan(), '2027-02-19T21:00:00Z', now)).toBe(false)
    expect(isGamePaused(plan(), '2027-02-20T21:00:00Z', now)).toBe(true)
    expect(isGamePaused(plan({ lastDay: null }), '2027-02-19T21:00:00Z', now)).toBe(true)
  })
  it('only once the team is paused, and not before knowing', () => {
    expect(isGamePaused(plan(), '2027-03-20T21:00:00Z', at('2027-02-19T12:00:00Z'))).toBe(false)
    expect(isGamePaused(undefined, '2027-03-20T21:00:00Z', now)).toBe(false)
  })
})

it('counts the days left', () => {
  expect(daysLeft('2027-02-16', at('2027-02-16T20:00:00Z'))).toBe(0)
  expect(daysLeft('2027-02-16', at('2027-02-09T20:00:00Z'))).toBe(7)
  // Across the change to summer time.
  expect(daysLeft('2027-03-30', at('2027-03-26T12:00:00Z'))).toBe(4)
})

it('has the same price as plan_cents() in the database', () => {
  expect([planCents(1, 0), planCents(6, 0), planCents(12, 3), planCents(3, 1), planCents(0, 2, 4)]).toEqual([1000, 6000, 22_800, 3900, 2400])
})

describe('newMonths', () => {
  it('goes on from the last day, or starts today once the team is paused', () => {
    expect(newMonths('2027-02-16', 1, '2027-02-10')).toEqual({ from: '2027-02-17', to: '2027-03-16' })
    expect(newMonths('2027-02-16', 1, '2027-02-19')).toEqual({ from: '2027-02-17', to: '2027-03-16' })
    expect(newMonths('2027-02-16', 1, '2027-02-20')).toEqual({ from: '2027-02-20', to: '2027-03-19' })
    expect(newMonths(null, 3, '2027-02-20')).toEqual({ from: '2027-02-20', to: '2027-05-19' })
  })
  it('gives whole months at the end of one', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2027-10-31', 4)).toBe('2028-02-29')
    expect(newMonths(null, 1, '2027-01-31')).toEqual({ from: '2027-01-31', to: '2027-02-28' })
    expect(newMonths('2027-12-31', 1, '2027-12-20')).toEqual({ from: '2028-01-01', to: '2028-01-31' })
  })
})
