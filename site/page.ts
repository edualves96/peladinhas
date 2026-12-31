// The frame every public page shares: the head, the top, the questions and the foot.

import type { PUBLIC_PAGES } from '../src/lib/addresses.ts'
import { WHATSAPP } from '../src/lib/contact.ts'
import { SPONSORS } from '../src/lib/partners.ts'

export const SITE = 'https://5aside.site'

/** Where people write to. It has to work: it forwards to the owner's inbox, in Cloudflare (docs/HOSTED-SETUP.md). */
export const CONTACT = 'contacto@5aside.site'

export interface Page {
  path: (typeof PUBLIC_PAGES)[number]
  /** What the page is called in the foot of the others. */
  label: string
  title: string
  description: string
  updated: string
  h1: string
  body: string
  questions?: { q: string; a: string }[]
  /** An article explains something. A tool does something. Anything else is just a page. */
  kind: 'Article' | 'WebApplication' | 'WebPage'
  /** Only for the pages that need it. */
  style?: string
  /** A file of site/browser, which goes inside the page. */
  script?: string
}

export const image = (name: string, alt: string, width = 390, height = 640) =>
  `<img src="/imagens/${name}.webp" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async">`

export const start = (text: string, href = '/') => `<p><a class="button" href="${href}">${text}</a></p>`

/** The date people read, from the same one search engines get. */
export const updatedOn = (day: string) =>
  `<p class="small">Atualizado em ${new Date(day).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.</p>`

/** Cloudflare hides email addresses in pages behind a script of its own, unless the page asks it not to. */
export const mailto = (subject: string, text = CONTACT) => `<!--email_off--><a href="mailto:${CONTACT}?subject=${encodeURIComponent(subject)}">${text}</a><!--/email_off-->`

/** " ou pelo WhatsApp", for right after the email. Nothing while there's no number. */
export const whatsapp = (number: string | null = WHATSAPP) => (number ? ` ou pelo <a href="https://wa.me/${number.slice(1)}" rel="noopener">WhatsApp</a>` : '')

const STYLE = `
*{box-sizing:border-box}
html{background:#0b0e13;color-scheme:dark}
body{margin:0;color:#f1f3f6;font:17px/1.65 Inter,system-ui,sans-serif}
header,main,footer{max-width:760px;margin:0 auto;padding:0 20px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:18px;padding-bottom:18px}
.logo{display:flex;align-items:center;gap:8px;color:#f1f3f6;font:700 26px/1 Titles,system-ui,sans-serif;text-decoration:none}
.logo span span{color:#c8f03c}
h1,h2,h3{line-height:1.12;text-wrap:balance}
h1{margin:28px 0 18px;font:700 clamp(40px,8vw,60px)/1.02 Titles,system-ui,sans-serif}
h2{margin:52px 0 14px;font:700 32px/1.1 Titles,system-ui,sans-serif}
h3{margin:28px 0 6px;font-size:18px}
p,li{color:#c9d1dc}
p{margin:0 0 14px}
.lead{font-size:19px}
.small,footer{color:#98a2b3;font-size:14px}
strong{color:#f1f3f6}
ul,ol{margin:0 0 14px;padding-left:22px}
li{margin:8px 0}
li::marker{color:#c8f03c;font-weight:700}
a{color:#c8f03c;text-underline-offset:3px}
a:hover{color:#e2ff7a}
a:focus-visible,.scroll:focus-visible{outline:2px solid #c8f03c;outline-offset:3px}
.button{display:inline-flex;align-items:center;min-height:48px;padding:8px 22px;border-radius:12px;background:#c8f03c;color:#0b0e13;font-weight:700;text-decoration:none}
.button:hover{background:#e2ff7a;color:#0b0e13}
.enter{padding:11px 0;font-size:15px;font-weight:600;text-decoration:none}
.beside{display:grid;gap:24px}
.beside>*{min-width:0}
img{display:block;width:100%;max-width:270px;height:auto;margin:8px auto;border:1px solid #262d38;border-radius:18px}
.scroll{overflow-x:auto;margin:0 0 14px;border:1px solid #262d38;border-radius:14px;background:#151a21}
table{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}
th,td{padding:10px 14px;text-align:left}
td{border-top:1px solid #262d38}
th{color:#98a2b3;font-size:13px;line-height:1.3;vertical-align:bottom}
td{color:#f1f3f6;white-space:nowrap}
@media (max-width:480px){table{font-size:14px}th{font-size:12px}th,td{padding:9px 7px}th:first-child,td:first-child{padding-left:12px}}
@media (max-width:380px){table{font-size:13px}th,td{padding:9px 4px}th:first-child,td:first-child{padding-left:9px}}
.faq h3{margin-top:22px}
footer{margin-top:56px;padding-top:20px;padding-bottom:36px;border-top:1px solid #262d38}
footer a{margin-right:18px;display:inline-block;padding:11px 0}
@media (min-width:720px){.beside{grid-template-columns:minmax(0,1fr) 270px;gap:40px}img{margin:0}}
`

const data = (json: object) => `<script type="application/ld+json">${JSON.stringify(json).replaceAll('<', '\\u003c')}</script>`

/** The app's fonts, from the same files, so that whoever goes on to the app already has them. */
export interface Fonts {
  text: string
  titles: string
}

/** Whoever pays to be here says so, to people and to Google (rel="sponsored"). Nothing at all while there's nobody. */
export const sponsorsStrip = () =>
  SPONSORS.length === 0
    ? ''
    : `<p class="sponsors"><span>Com o apoio de</span> ${SPONSORS.map((x) => `<a href="${x.url}" rel="sponsored noopener">${x.logo ? `<img src="/imagens/${x.logo}" alt="${x.name}" height="32" loading="lazy">` : x.name}</a>`).join(' ')}</p>\n`

export function pageHtml(page: Page, fonts: Fonts, links: { path: string; label: string }[], script = '') {
  const url = SITE + page.path
  const org = { '@type': 'Organization', name: '5aside', url: `${SITE}/`, logo: `${SITE}/pwa-512x512.png` }
  const questions = page.questions ?? []
  const about = { url, description: page.description, inLanguage: 'pt-PT', image: `${SITE}/imagens/partilha.jpg`, dateModified: page.updated }
  return `<!doctype html>
<html lang="pt-PT">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.title}</title>
<meta name="description" content="${page.description}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0B0E13">
<meta property="og:type" content="${page.kind === 'Article' ? 'article' : 'website'}">
<meta property="og:site_name" content="5aside">
<meta property="og:locale" content="pt_PT">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${page.h1}">
<meta property="og:description" content="${page.description}">
<meta property="og:image" content="${SITE}/imagens/partilha.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="5aside: organiza o futebol 5 da tua equipa">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/logo.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon-180x180.png">
<style>
@font-face{font-family:Inter;src:url(${fonts.text}) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:Titles;src:url(${fonts.titles}) format("woff2");font-weight:700;font-display:swap}${STYLE}${page.style ?? ''}</style>
${data({
  '@context': 'https://schema.org',
  '@graph': [
    page.kind === 'Article'
      ? { '@type': 'Article', headline: page.h1, ...about, author: org, publisher: org }
      : page.kind === 'WebApplication'
        ? { '@type': 'WebApplication', name: page.h1, ...about, applicationCategory: 'SportsApplication', operatingSystem: 'Android, iOS, Windows, macOS', isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' }, publisher: org }
        : { '@type': 'WebPage', name: page.h1, ...about, publisher: org },
    ...(questions.length ? [{ '@type': 'FAQPage', url, inLanguage: 'pt-PT', mainEntity: questions.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : []),
  ],
})}
</head>
<body>
<header>
<a class="logo" href="/" aria-label="5aside"><svg width="30" height="30" viewBox="-164 -164 328 328" fill="none" stroke="#c8f03c" stroke-width="26" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><circle r="150"/><path d="M0-70 66.6-21.6 41.1 56.6-41.1 56.6-66.6-21.6Z" fill="#c8f03c"/><path d="M0-70V-150M66.6-21.6 142.7-46.4M41.1 56.6 88.2 121.4M-41.1 56.6-88.2 121.4M-66.6-21.6-142.7-46.4"/></svg><span><span>5</span>aside</span></a>
<a class="enter" href="/">Entrar</a>
</header>
<main>
<h1>${page.h1}</h1>
${page.body.trim()}
${questions.length ? `<section class="faq">\n<h2>Perguntas frequentes</h2>\n${questions.map(({ q, a }) => `<h3>${q}</h3>\n<p>${a}</p>`).join('\n')}\n</section>\n` : ''}</main>
<footer>
${sponsorsStrip()}<a href="/">Abrir a 5aside</a>
${links.map((x) => `<a href="${x.path}">${x.label}</a>`).join('\n')}
</footer>
${script ? `<script>${script.trim().replaceAll('</script', '<\\/script')}</script>\n` : ''}</body>
</html>
`
}
