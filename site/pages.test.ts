import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isAppAddress, PUBLIC_PAGES } from '../src/lib/addresses'
import { llmsTxt, pageHtml, PAGES, sitemapXml } from './pages'

const fonts = { text: '/assets/a.woff2', titles: '/assets/b.woff2' }
const all = PAGES.map((page) => ({ page, html: pageHtml(page, fonts) }))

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
      const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]!)
      expect(links.filter((href) => !isAppAddress(href) && !PUBLIC_PAGES.some((path) => path === href))).toEqual([])
      const pictures = [...html.matchAll(/\/imagens\/([\w.-]+)/g)].map((m) => m[1]!)
      expect(pictures.filter((name) => !existsSync(`site/images/${name}`))).toEqual([])
    }
  })

  it('have the same questions for people and for search engines', () => {
    for (const { page, html } of all) {
      const json = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]!) as { '@graph': { '@type': string; mainEntity?: { name: string }[] }[] })
      const asked = json[0]!['@graph'].find((x) => x['@type'] === 'FAQPage')!.mainEntity!.map((x) => x.name)
      expect(asked).toEqual(page.questions.map((x) => x.q))
      for (const question of asked) expect(html).toContain(`<h3>${question}</h3>`)
    }
  })

  it('have valid data for search engines on the home page', () => {
    const home = readFileSync('index.html', 'utf8').replace(/<!--[^]*?-->/g, '')
    expect(() => JSON.parse(home.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]!)).not.toThrow()
    // It answers for every address of the app, so it can't say which one it is.
    expect(home).not.toMatch(/rel="canonical"|og:url|name="robots"/)
  })
})
