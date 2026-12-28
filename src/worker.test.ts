import { afterEach, describe, expect, it, vi } from 'vitest'
import html from '../index.html?raw'
import worker from './worker'

const file = async (_: Request) => new Response(html, { headers: { 'Content-Type': 'text/html', ETag: '"1"', 'Content-Length': '1' } })
const env = { ASSETS: { fetch: file }, SUPABASE_URL: 'https://database.test', SUPABASE_PUBLISHABLE_KEY: 'public' }
const ask = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://5aside.test${path}`, init), env)
const page = { name: 'Taça <b>', venue: 'Pousos', starts_on: '2027-03-06', state: 'live', teams: [{}, {}] }

afterEach(() => vi.unstubAllGlobals())

describe('the site, when no file has that address', () => {
  it('says a code file is missing, and that nobody should store that answer', async () => {
    const answer = await ask('/assets/index-NEXT.js')
    expect(answer.status).toBe(404)
    expect(answer.headers.get('Cache-Control')).toBe('no-store')
  })

  it('sends the page for the screens of the app, and asks Google to leave them out', async () => {
    const answer = await ask('/jogo/1')
    expect(await answer.text()).toBe(html)
    expect(answer.status).toBe(200)
    expect(answer.headers.get('X-Robots-Tag')).toBe('noindex')
    expect(answer.headers.get('ETag')).toBeNull()
  })

  it('says when an address does not exist, with the app that explains it', async () => {
    const answer = await ask('/nao-existe')
    expect(answer.status).toBe(404)
    expect(await answer.text()).toBe(html)
  })

  it('puts the name of the tournament in the preview, asking the database as anyone would', async () => {
    const database = vi.fn(async (_url: string, _init: RequestInit) => Response.json(page))
    vi.stubGlobal('fetch', database)
    const answer = await ask('/torneio/ABCD2345EFGH')
    expect(await answer.text()).toContain('<title>Taça &#60;b&#62; · Torneio na 5aside</title>')
    expect(answer.headers.get('X-Robots-Tag')).toBe('noindex')
    expect(database.mock.calls[0]![0]).toBe('https://database.test/rest/v1/rpc/tournament_page')
    expect(database.mock.calls[0]![1].body).toBe('{"p_code":"ABCD2345EFGH"}')
  })

  it('still opens the page when the database does not answer', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('timeout')))
    const answer = await ask('/torneio/ABCD2345EFGH')
    expect(answer.status).toBe(200)
    expect(await answer.text()).toBe(html)
    vi.stubGlobal('fetch', async () => new Response('no', { status: 500 }))
    expect(await (await ask('/torneio/ABCD2345EFGH')).text()).toBe(html)
  })

  it('answers a question about the page without the page', async () => {
    const answer = await ask('/convite/abc', { method: 'HEAD' })
    expect(answer.status).toBe(200)
    expect(await answer.text()).toBe('')
  })
})
