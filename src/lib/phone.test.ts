import { describe, expect, it } from 'vitest'
import { isMobile, parsePhone, showPhone, whatsappUrl } from './phone'

describe('phone numbers', () => {
  it('reads them however they are written', () => {
    for (const text of ['912345678', '912 345 678', ' 912-345-678 ', '+351 912 345 678', '00351912345678', '(+351) 912.345.678']) expect(parsePhone(text)).toBe('+351912345678')
    expect(parsePhone('213 456 789')).toBe('+351213456789')
    expect(parsePhone('+34 612 345 678')).toBe('+34612345678')
  })

  it('refuses what is not a number', () => {
    for (const text of ['', '91234567', '9123456789', '512345678', '+351 12345678', '+351 512345678', 'ligar 912345678', '+0123456789', '+34']) expect(parsePhone(text)).toBeNull()
  })

  it('shows Portuguese ones without the country', () => {
    expect(showPhone('+351912345678')).toBe('912 345 678')
    expect(showPhone('+34612345678')).toBe('+34612345678')
    expect(isMobile('+351912345678')).toBe(true)
    expect(isMobile('+351213456789')).toBe(false)
    expect(whatsappUrl('+351912345678')).toBe('https://wa.me/351912345678')
  })
})
