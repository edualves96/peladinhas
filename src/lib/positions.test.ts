import { describe, expect, it } from 'vitest'
import pt from '@/locales/pt-PT.json'
import { POSITIONS, toPosition } from './positions'

describe('positions', () => {
  it('has a full and a short name for every position', () => {
    for (const p of POSITIONS) {
      expect(pt.profile.positions[p]).toBeTruthy()
      expect(pt.common.positionsShort[p]).toBeTruthy()
    }
  })
  it('ignores values it does not know', () => {
    expect(toPosition('pivo')).toBe('pivo')
    expect(toPosition('striker')).toBeNull()
    expect(toPosition(null)).toBeNull()
  })
})
