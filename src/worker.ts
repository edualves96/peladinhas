import { isAppAddress } from './lib/addresses'
import { previewOf, withPreview, type Ask } from './lib/linkPreview'

/**
 * Runs on Cloudflare, only when no file has the address that was asked for, and it isn't a browser opening a page (see
 * wrangler.jsonc). So in practice it answers WhatsApp and the like, which read a link to show a preview, and search engines.
 * Some older browsers get here too, so what it sends is always the whole app.
 */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    // For a few seconds during a release, someone can ask for a code file that isn't there yet. The
    // answer used to be the page itself, to be kept for a year: a phone that stored it opened blank.
    if (pathname.startsWith('/assets/')) {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }
    // Anything else is one of the app's screens, such as an invite link: the page. Asked for from the start, so
    // that the answer is never "you already have it": it may be a different one now.
    const page = await env.ASSETS.fetch(new Request(request.url, { method: request.method }))
    if (!page.ok) return page

    const headers = new Headers(page.headers)
    headers.set('X-Robots-Tag', 'noindex')
    headers.set('Cache-Control', 'no-cache')
    headers.delete('ETag')
    headers.delete('Content-Length')
    // An address that doesn't exist still opens the app, which says so. Search engines need the number too.
    const init = { status: isAppAddress(pathname) ? 200 : 404, headers }
    if (request.method === 'HEAD') return new Response(null, init)

    // Without the name of the tournament, the link still works and has the site's own preview.
    const preview = await previewOf(pathname, askDatabase(env)).catch(() => null)
    const html = await page.text()
    return new Response(preview ? withPreview(html, preview) : html, init)
  },
}

/** As anyone without an account. WhatsApp doesn't wait long for a preview, so neither does this. */
const askDatabase = (env: Env): Ask => async (name, code) => {
  const answer = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_code: code }),
    signal: AbortSignal.timeout(2000),
  })
  return answer.ok ? answer.json() : null
}
