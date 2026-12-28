import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import type { Plugin } from 'vite'
import { llmsTxt, pageHtml, PAGES, robotsTxt, sitemapXml } from './pages.ts'

const images = fileURLToPath(new URL('./images/', import.meta.url))

/** Adds the public pages to the real site. The demo gets none of it, and asks search engines not to list it. */
export function publicPages(demo: boolean): Plugin {
  return {
    name: '5aside-public-pages',
    transformIndexHtml: (html) =>
      demo ? html.replace(/<!-- site -->[^]*?<!-- \/site -->/g, '').replace('</head>', '  <meta name="robots" content="noindex" />\n    <title>5aside</title>\n  </head>') : html,
    generateBundle(_, bundle) {
      if (demo) return
      const font = (name: string) => {
        const file = Object.keys(bundle).find((path) => path.includes(name) && path.endsWith('.woff2'))
        if (!file) throw new Error(`The public pages need the font ${name}, and the app no longer has it`)
        return `/${file}`
      }
      const fonts = { text: font('inter-latin-wght-normal'), titles: font('barlow-condensed-latin-700-normal') }
      const add = (fileName: string, source: string | Uint8Array) => this.emitFile({ type: 'asset', fileName, source })
      for (const page of PAGES) add(`${page.path.slice(1)}.html`, pageHtml(page, fonts))
      for (const name of readdirSync(images)) add(`imagens/${name}`, readFileSync(images + name))
      add('robots.txt', robotsTxt)
      add('sitemap.xml', sitemapXml)
      add('llms.txt', llmsTxt)
    },
  }
}
