import { describe, expect, it } from 'vitest'
import worker from './worker'

const env = { ASSETS: { fetch: async (request: Request) => new Response(`page for ${new URL(request.url).pathname}`) } }
const ask = (path: string) => worker.fetch(new Request(`https://5aside.test${path}`), env)

describe('the site, when no file has that address', () => {
  it('says a code file is missing, and that nobody should store that answer', async () => {
    const answer = await ask('/assets/index-NEXT.js')
    expect(answer.status).toBe(404)
    expect(answer.headers.get('Cache-Control')).toBe('no-store')
  })

  it('sends the page for the screens of the app', async () => {
    expect(await (await ask('/convite/abc')).text()).toBe('page for /convite/abc')
    expect(await (await ask('/jogo/1')).text()).toBe('page for /jogo/1')
  })
})
