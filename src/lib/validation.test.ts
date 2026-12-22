import { describe, expect, it } from 'vitest'
import { isValidDisplayName, isValidEmail, normaliseEmail, onlyDigits } from './validation'

describe('email', () => {
  it('normalises case and spaces', () => {
    expect(normaliseEmail('  Joao.M@Gmail.COM ')).toBe('joao.m@gmail.com')
  })

  it('accepts ordinary addresses and rejects obvious mistakes', () => {
    expect(isValidEmail('joao@exemplo.pt')).toBe(true)
    expect(isValidEmail('joao@exemplo')).toBe(false)
    expect(isValidEmail('joao exemplo.pt')).toBe(false)
    expect(isValidEmail('')).toBe(false)
  })
})

describe('login code', () => {
  it('keeps only the first 6 digits of a pasted code', () => {
    expect(onlyDigits('123 456')).toBe('123456')
    expect(onlyDigits('Código: 987-654-321')).toBe('987654')
    expect(onlyDigits('abc')).toBe('')
  })
})

describe('display name', () => {
  it('needs 2 to 40 characters, ignoring surrounding spaces', () => {
    expect(isValidDisplayName('Rui')).toBe(true)
    expect(isValidDisplayName(' J ')).toBe(false)
    expect(isValidDisplayName('x'.repeat(41))).toBe(false)
  })
})
