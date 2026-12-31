import { describe, expect, it } from 'vitest'
import { siteOf, toLink } from './externals'

describe('the link of a tournament from outside', () => {
  it('gets its https when it was left out', () => {
    expect(toLink(' www.exemplo.pt/taca ')).toBe('https://www.exemplo.pt/taca')
    expect(toLink('exemplo.pt')).toBe('https://exemplo.pt/')
    expect(toLink('http://exemplo.pt/a?b=c#d')).toBe('http://exemplo.pt/a?b=c#d')
    expect(toLink('HTTPS://Exemplo.pt/Taca')).toBe('https://exemplo.pt/Taca')
  })
  it('is only ever a web address', () => {
    for (const text of ['', 'taça', 'javascript:alert(1)', 'data:text/html,x.pt', 'mailto:rui@exemplo.pt', 'rui@exemplo.pt', 'https://facebook.com@exemplo.pt', 'ftp://exemplo.pt', 'exemplo.pt e outro.pt', 'https://']) expect(toLink(text), text).toBeNull()
  })
  it('says which site it opens', () => {
    expect(siteOf('https://www.exemplo.pt/taca')).toBe('exemplo.pt')
    expect(siteOf('https://m.facebook.com/x')).toBe('m.facebook.com')
  })
})
