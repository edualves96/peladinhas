import { describe, expect, it } from 'vitest'
import { toPlaces } from '@/features/map/searchPlace'
import { currentInvites, inviteChoices, roundArea, type MyInviteVM } from './players'

const now = new Date('2027-02-01T12:00:00Z').getTime()
const invite: MyInviteVM = {
  gameId: 'g', status: 'pending', team: 'Quintas FC', invitedBy: 'Carla', kind: 'game', startsAt: '2027-02-04T20:00:00Z', endsAt: '2027-02-04T21:00:00Z', cancelled: false,
  details: { venue: { name: 'Campo do Bairro', address: '', pin: null }, eachCents: 500, going: 8, minPlayers: 10 },
}
const full = { ...invite.details!, going: 10 }

describe('roundArea', () => {
  it('keeps about 1 km, never the exact point', () => {
    expect(roundArea({ lat: 38.757349, lon: -9.144821 })).toEqual({ lat: 38.76, lon: -9.14 })
  })
})

describe('inviteChoices', () => {
  const can = (change: Partial<MyInviteVM>, at = now) => {
    const { accept, decline, leave } = inviteChoices({ ...invite, ...change }, at)
    return [accept && 'accept', decline && 'decline', leave && 'leave'].filter(Boolean).join(' ')
  }
  it('offers only what the database would accept', () => {
    expect(can({})).toBe('accept decline')
    expect(can({ status: 'accepted' })).toBe('leave')
    expect(can({ status: 'accepted', details: full })).toBe('leave')
    expect(can({ status: 'declined' })).toBe('accept')
    expect(can({ status: 'left' })).toBe('accept')
    expect(can({ status: 'left', details: full })).toBe('')
    expect(can({ status: 'full', details: null })).toBe('')
    expect(can({ status: 'removed', details: null })).toBe('')
  })
  it('stops at the start, and accepts nothing when cancelled', () => {
    const start = new Date(invite.startsAt).getTime()
    expect(can({}, start)).toBe('')
    expect(can({ status: 'accepted' }, start)).toBe('')
    expect(can({ cancelled: true })).toBe('decline')
  })
})

describe('currentInvites', () => {
  it('shows what waits for an answer and the games I said yes to, until they end', () => {
    const list = (['pending', 'accepted', 'declined', 'left', 'removed', 'full'] as const).map((status) => ({ ...invite, status }))
    expect(currentInvites(list, now).map((i) => i.status)).toEqual(['pending', 'accepted'])
    expect(currentInvites(list, new Date('2027-02-04T20:30:00Z').getTime()).map((i) => i.status)).toEqual(['accepted'])
    expect(currentInvites(list, new Date('2027-02-04T21:00:00Z').getTime())).toEqual([])
    expect(currentInvites([{ ...invite, cancelled: true }, { ...invite, status: 'accepted', cancelled: true }], now).map((i) => i.status)).toEqual(['accepted'])
  })
})

describe('toPlaces', () => {
  const at = (properties: Record<string, string>, coordinates: [number, number] = [-9.14, 38.75]) => ({ geometry: { coordinates }, properties })
  it('says what each result is and where', () => {
    expect(toPlaces({ features: [at({ name: 'Campo do Bairro', street: 'Rua A', housenumber: '3', district: 'Alvalade', city: 'Lisboa', country: 'Portugal' }), at({ street: 'Rua B', city: 'Porto', country: 'Portugal' }), at({ name: 'Vigo', country: 'España' })] })).toEqual([
      { lat: 38.75, lon: -9.14, name: 'Campo do Bairro', detail: 'Rua A 3, Alvalade, Lisboa' },
      { lat: 38.75, lon: -9.14, name: 'Rua B', detail: 'Porto' },
      { lat: 38.75, lon: -9.14, name: 'Vigo', detail: 'España' },
    ])
  })
  it('leaves out repeats and anything without a place', () => {
    expect(toPlaces({ features: [at({ name: 'Lisboa', city: 'Lisboa' }), at({ name: 'Lisboa', city: 'Lisboa' }, [-9.1, 38.7]), { properties: { name: 'X' } }, at({})] })).toHaveLength(1)
    expect(toPlaces({})).toEqual([])
  })
})
