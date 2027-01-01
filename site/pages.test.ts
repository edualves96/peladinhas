import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isAppAddress, PUBLIC_PAGES } from '../src/lib/addresses'
import { WHATSAPP } from '../src/lib/contact'
import { SPONSORS, SUPPORTED } from '../src/lib/partners'
import { CONTACT, pageHtml, sponsorsStrip, whatsapp } from './page'
import { llmsTxt, PAGES, sitemapXml } from './pages'
import { TEAM_PRICE } from './pages/prices'

const fonts = { text: '/assets/a.woff2', titles: '/assets/b.woff2' }
const all = PAGES.map((page) => ({ page, html: pageHtml(page, fonts, PAGES, page.script && 'draw()') }))

const linksOf = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]!)
// Outside 5aside.site, only what's meant to be there: the inbox, WhatsApp, the data protection authority and how long Anthropic keeps what people write to The Coach.
const isKnown = (href: string) =>
  isAppAddress(href) || PUBLIC_PAGES.some((path) => path === href) || href.startsWith(`mailto:${CONTACT}?subject=`) || ['https://wa.me/', `https://wa.me/${WHATSAPP?.slice(1)}`, 'https://www.cnpd.pt/', 'https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data', ...SPONSORS.map((x) => x.url), ...SUPPORTED.map((x) => x.url)].includes(href)

describe('the public pages', () => {
  it('are the ones in the list of addresses, and all in the sitemap', () => {
    expect(PAGES.map((page) => page.path)).toEqual([...PUBLIC_PAGES])
    for (const { path } of PAGES) {
      expect(sitemapXml).toContain(`<loc>https://5aside.site${path}</loc>`)
      expect(llmsTxt).toContain(`https://5aside.site${path}`)
    }
  })

  it('have one title, a length Google shows whole, and say their own address', () => {
    for (const { page, html } of all) {
      expect(html.match(/<h1>/g)).toHaveLength(1)
      expect(page.title.length).toBeLessThanOrEqual(60)
      expect(page.description.length).toBeLessThanOrEqual(155)
      expect(html).toContain(`<link rel="canonical" href="https://5aside.site${page.path}">`)
      expect(html).not.toContain('noindex')
      expect(html).not.toContain('undefined')
    }
  })

  it('only link to addresses that exist, and only show pictures that exist', () => {
    for (const { html } of all) {
      expect(linksOf(html).filter((href) => !isKnown(href))).toEqual([])
      const pictures = [...html.matchAll(/\/imagens\/([\w.-]+)/g)].map((m) => m[1]!)
      expect(pictures.filter((name) => !existsSync(`site/images/${name}`))).toEqual([])
    }
  })

  it('have the same questions for people and for search engines', () => {
    for (const { page, html } of all) {
      expect(html.includes('FAQPage')).toBe(Boolean(page.questions))
      if (!page.questions) continue
      const json = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]!) as { '@graph': { '@type': string; mainEntity?: { name: string }[] }[] })
      const asked = json[0]!['@graph'].find((x) => x['@type'] === 'FAQPage')!.mainEntity!.map((x) => x.name)
      expect(asked).toEqual(page.questions.map((x) => x.q))
      for (const question of asked) expect(html).toContain(`<h3>${question}</h3>`)
    }
  })

  it('say the prices we charge, and nowhere that teams are free', () => {
    const html = all.find(({ page }) => page.path === '/precos')!.html
    const rows = [...html.matchAll(/<tr><td>Até (.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => `${m[1]}: ${m[2]}`)
    expect(rows).toEqual([
      '15 pessoas: €10', '20 pessoas: €13', '25 pessoas: €16', '30 pessoas: €19',
      '10 equipas: €10', '12 equipas: €11', '16 equipas: €13', '20 equipas: €15', '24 equipas: €17', '32 equipas: €21',
    ]) // prettier-ignore
    // The home page has a text of its own.
    const home = readFileSync('index.html', 'utf8')
    expect(home).toContain(TEAM_PRICE)
    for (const text of [home, llmsTxt, ...all.map((x) => x.html)]) expect(text).not.toMatch(/por agora[^.]*grátis/i)
  })

  it('show a WhatsApp number only when there is one', () => {
    expect(whatsapp(null)).toBe('')
    expect(whatsapp('+351912345678')).toContain('href="https://wa.me/351912345678"')
  })

  it('have valid data for search engines on the home page', () => {
    const home = readFileSync('index.html', 'utf8').replace(/<!--[^]*?-->/g, '')
    expect(() => JSON.parse(home.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]!)).not.toThrow()
    // It answers for every address of the app, so it can't say which one it is.
    expect(home).not.toMatch(/rel="canonical"|og:url|name="robots"/)
  })

  it('explain the app on the home page, with links that exist and nobody\'s email', () => {
    const home = readFileSync('index.html', 'utf8')
    expect(home).toMatch(/<!-- pages -->/)
    expect(home).toMatch(/<!-- sponsors -->/)
    const links = linksOf(home)
    expect(links).toContain('/sorteio-de-equipas')
    expect(links.filter((href) => !isKnown(href))).toEqual([])
    // Cloudflare would change the page to hide one, and the app checks that its page arrives as it was made.
    expect(home).not.toContain('@5aside')
  })

  it('keep every sponsor marked as one, for people and for Google', () => {
    const partner = { name: 'Café Central', url: 'https://example.com/', text: 'Café.' }
    SPONSORS.push(partner)
    const strip = sponsorsStrip()
    SPONSORS.pop()
    expect(strip).toContain('Com o apoio de')
    expect(strip).toContain('<a href="https://example.com/" rel="sponsored noopener">Café Central</a>')
    expect(sponsorsStrip()).toBe('')
  })
})
