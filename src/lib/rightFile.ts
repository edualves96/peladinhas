/** Whether a file that arrived for an update is the right one. During a release, a server can still
    answer from the version before: with the page in place of a file it doesn't have, or with the old
    page, which asks for code that's gone. Storing either one leaves a blank screen.
    `files` has the full address of everything in the new version. */
export async function isRightFile(url: string, response: Response, files: ReadonlySet<string>): Promise<boolean> {
  if (!response.ok) return false
  const isPage = (response.headers.get('Content-Type') ?? '').includes('text/html')
  if (!new URL(url).pathname.endsWith('.html')) return !isPage
  if (!isPage) return false
  const page = await response.clone().text()
  const code = [...page.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+\.(?:js|css))"/g)]
  return code.length > 0 && code.every(([, path]) => files.has(new URL(path!, url).href))
}
