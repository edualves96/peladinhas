import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { build, type Plugin } from 'vite'
import { pageHtml, sponsorsStrip } from './page.ts'
import { llmsTxt, PAGES, robotsTxt, sitemapXml } from './pages.ts'

const images = fileURLToPath(new URL('./images/', import.meta.url))

/** The script of a page, with what it uses, in one piece. On its own, so that the app's files stay as they are. */
async function bundle(name: string) {
  const input = fileURLToPath(new URL(`./browser/${name}`, import.meta.url))
  const result = await build({ configFile: false, logLevel: 'warn', publicDir: false, build: { write: false, rolldownOptions: { input, output: { format: 'iife' } } } })
  const chunk = [result].flat().flatMap((x) => ('output' in x ? x.output : [])).find((x) => x.type === 'chunk')
  if (!chunk) throw new Error(`Nothing came out of ${name}`)
  return chunk.code
}

const footLinks = PAGES.map((page) => `<a href="${page.path}">${page.label}</a>`).join('\n        ')

/** Adds the public pages to the real site. The demo gets none of it, and asks search engines not to list it. */
export function publicPages(demo: boolean): Plugin {
  return {
    name: '5aside-public-pages',
    transformIndexHtml: (html) =>
      demo ? html.replace(/<!-- site -->[^]*?<!-- \/site -->/g, '').replace('</head>', '  <meta name="robots" content="noindex" />\n    <title>5aside</title>\n  </head>') : html.replace('<!-- pages -->', footLinks).replace('<!-- sponsors -->', sponsorsStrip()),
    async generateBundle(_, files) {
      if (demo) return
      const font = (name: string) => {
        const file = Object.keys(files).find((path) => path.includes(name) && path.endsWith('.woff2'))
        if (!file) throw new Error(`The public pages need the font ${name}, and the app no longer has it`)
        return `/${file}`
      }
      const fonts = { text: font('inter-latin-wght-normal'), titles: font('barlow-condensed-latin-700-normal') }
      const add = (fileName: string, source: string | Uint8Array) => this.emitFile({ type: 'asset', fileName, source })
      for (const page of PAGES) add(`${page.path.slice(1)}.html`, pageHtml(page, fonts, PAGES, page.script && (await bundle(page.script))))
      for (const name of readdirSync(images)) add(`imagens/${name}`, readFileSync(images + name))
      add('robots.txt', robotsTxt)
      add('sitemap.xml', sitemapXml)
      add('llms.txt', llmsTxt)
    },
  }
}
