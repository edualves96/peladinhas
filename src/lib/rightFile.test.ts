import { describe, expect, it } from 'vitest'
import { isRightFile } from './rightFile'

const site = 'https://5aside.test'
const files = new Set(['/index.html', '/assets/index-NEW.js', '/assets/index-NEW.css', '/logo.svg'].map((path) => site + path))
const page = (js: string) =>
  new Response(`<link rel="icon" href="/logo.svg"><script type="module" crossorigin src="/assets/${js}"></script><link rel="stylesheet" href="/assets/index-NEW.css">`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
const code = (status = 200) => new Response('code', { status, headers: { 'Content-Type': 'text/javascript' } })

describe('isRightFile', () => {
  it('takes the files of the new version', async () => {
    expect(await isRightFile(`${site}/assets/index-NEW.js`, code(), files)).toBe(true)
    expect(await isRightFile(`${site}/index.html`, page('index-NEW.js'), files)).toBe(true)
  })

  it('refuses the page in place of code or an image', async () => {
    expect(await isRightFile(`${site}/assets/index-NEW.js`, page('index-OLD.js'), files)).toBe(false)
    expect(await isRightFile(`${site}/logo.svg`, page('index-NEW.js'), files)).toBe(false)
  })

  it('refuses the page of another version, whose code would be missing', async () => {
    expect(await isRightFile(`${site}/index.html`, page('index-OLD.js'), files)).toBe(false)
  })

  it("refuses a page that isn't the app, such as one about maintenance", async () => {
    const answer = new Response('<h1>Back soon</h1>', { headers: { 'Content-Type': 'text/html' } })
    expect(await isRightFile(`${site}/index.html`, answer, files)).toBe(false)
  })

  it('refuses an error, and anything but a page in place of the page', async () => {
    expect(await isRightFile(`${site}/assets/index-NEW.js`, code(404), files)).toBe(false)
    expect(await isRightFile(`${site}/index.html`, code(), files)).toBe(false)
  })

  it('leaves the page readable for whoever stores it', async () => {
    const answer = page('index-NEW.js')
    await isRightFile(`${site}/index.html`, answer, files)
    expect(await answer.text()).toContain('index-NEW.js')
  })

  it("doesn't mind what else is on the page, such as a script Cloudflare adds", async () => {
    const answer = new Response('<script src="https://static.cloudflareinsights.com/beacon.min.js"></script><script src="/assets/index-NEW.js"></script>', { headers: { 'Content-Type': 'text/html' } })
    expect(await isRightFile(`${site}/index.html`, answer, files)).toBe(true)
  })

  it('works under /peladinhas/, where the demo lives', async () => {
    const demo = new Set([`${site}/peladinhas/assets/index-NEW.js`])
    const answer = new Response('<script src="/peladinhas/assets/index-NEW.js"></script>', { headers: { 'Content-Type': 'text/html' } })
    expect(await isRightFile(`${site}/peladinhas/index.html`, answer, demo)).toBe(true)
  })
})
