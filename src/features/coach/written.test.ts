import { describe, expect, it } from 'vitest'
import { paceOf, wordsBy, wordsOf } from './written'

describe('an answer written out word by word', () => {
  const text = 'É simples:\n1. Abre «Equipa».\n2. Toca em «Copiar link».'
  it('loses nothing on the way, not even a line break', () => {
    expect(wordsOf(text).join('')).toBe(text)
    expect(wordsOf(text)).toHaveLength(10)
  })
  it('starts with the first word and ends with the last', () => {
    expect(wordsBy(0, 10)).toBe(1)
    expect(wordsBy(paceOf(10), 10)).toBe(2)
    expect(wordsBy(paceOf(10) * 9, 10)).toBe(10)
    expect(wordsBy(60_000, 10)).toBe(10)
  })
  it('never takes longer than four seconds', () => {
    for (const words of [1, 40, 89, 400, 2000]) expect(wordsBy(4000, words)).toBe(words)
    expect(wordsBy(1000, 400)).toBeLessThan(400)
  })
  it('has nothing to write when there is nothing', () => {
    expect(wordsOf('')).toEqual([])
    expect(wordsBy(0, 0)).toBe(0)
  })
})
