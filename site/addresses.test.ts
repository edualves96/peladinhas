import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isAppAddress, PUBLIC_PAGES } from '../src/lib/addresses'

const read = (path: string) => readFileSync(path, 'utf8')

// Every address in the router, as written there: '/torneio/$code'.
const routes = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx') || file.endsWith('.ts'))
  .flatMap((file) => [...read(`src/${file}`).matchAll(/\bpath: '(\/[^']*)'/g)].map((m) => m[1]!))

describe('the addresses', () => {
  it('knows every one of the app, and nothing else', () => {
    expect(routes.length).toBeGreaterThan(15)
    expect(routes.filter((path) => !isAppAddress(path))).toEqual([])
    expect(['/nao-existe', '/wp-login.php', '/futebol-5', '/torneio-futebol-5'].filter(isAppAddress)).toEqual([])
  })

  it('asks Google to leave out every address of the app, but not the home page nor the public pages', () => {
    const rules = [...read('public/_headers').matchAll(/^(\/\S*)\n {2}X-Robots-Tag: noindex/gm)].map((m) => m[1]!)
    const hidden = (path: string) => rules.some((rule) => (rule.endsWith('*') ? path.startsWith(rule.slice(0, -1)) : path === rule))
    expect(routes.filter((path) => path !== '/' && !hidden(path))).toEqual([])
    expect(['/', '/sitemap.xml', '/imagens/partilha.jpg', ...PUBLIC_PAGES].filter(hidden)).toEqual([])
  })
})
