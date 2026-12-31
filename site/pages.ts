// The pages of 5aside.site that aren't the app, for people and for search engines. site/plugin.ts adds them to the build.
// Each one has its own file in site/pages, and site/page.ts is what they share. docs/SEARCH.md says why they exist.

import { BASE_PLACES, euros, PACK_CENTS, PLACES_PER_PACK } from '../src/lib/prices.ts'
import { SITE } from './page.ts'
import { contact } from './pages/contact.ts'
import { groupGames } from './pages/group-games.ts'
import { prices, TEAM_PRICE } from './pages/prices.ts'
import { privacy } from './pages/privacy.ts'
import { sponsors } from './pages/sponsors.ts'
import { teamDraw } from './pages/team-draw.ts'
import { PRICE, tournament } from './pages/tournament.ts'

/** In the order they appear at the foot of each page, which is the order of src/lib/addresses.ts. */
export const PAGES = [groupGames, tournament, teamDraw, prices, sponsors, contact, privacy]

/** Nothing is off limits: what isn't for Google says so itself, and a search engine has to be able to read that. */
export const robotsTxt = `User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`

export const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc></url>
${PAGES.map(({ path, updated }) => `  <url><loc>${SITE}${path}</loc><lastmod>${updated}</lastmod></url>`).join('\n')}
</urlset>
`

/** A summary for AI assistants: https://llmstxt.org. The same facts as the pages. */
export const llmsTxt = `# 5aside

> App em português (de Portugal) para organizar futebol 5 entre amigos e torneios de futebol 5. Funciona no browser e pode ser instalada no Android, no iPhone e no computador. Entra-se com o email, sem palavra-passe.

- Para equipas: marcar jogos e treinos, responder quem vai, lembretes, sondagens, equipas equilibradas, dividir o preço do campo, encontrar jogadores perto e jogar contra outras equipas. ${TEAM_PRICE} Cada ${PLACES_PER_PACK} lugares acima de ${BASE_PLACES} custam mais ${euros(PACK_CENTS)} por mês. Nada se renova sozinho.
- Para torneios: liga, eliminatórias, ou grupos e eliminatórias, com 2 a 32 equipas. ${PRICE} Não é preciso ter equipa.
- A 5aside nunca recebe o dinheiro do campo nem o das inscrições: só mostra quem já pagou o campo.
- Sorteio de equipas equilibradas, grátis e sem conta: ${SITE}/sorteio-de-equipas
- Também serve para futebol 6, futebol 7 e futsal.

## Páginas

${PAGES.map(({ path, h1, description }) => `- [${h1}](${SITE}${path}): ${description}`).join('\n')}
- [Entrar ou criar conta](${SITE}/)
`
