/** Runs on Cloudflare, only when no file has the address that was asked for (see wrangler.jsonc). */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    // For a few seconds during a release, someone can ask for a code file that isn't there yet. The
    // answer used to be the page itself, to be kept for a year: a phone that stored it opened blank.
    if (new URL(request.url).pathname.startsWith('/assets/')) {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }
    // Anything else is one of the app's screens, such as an invite link: the page.
    return env.ASSETS.fetch(request)
  },
}
