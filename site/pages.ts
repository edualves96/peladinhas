// The pages of 5aside.site that aren't the app: what it is, and how to organise a tournament. Plain HTML that opens
// without the app, for people and for whatever reads the web (Google, ChatGPT and the like). See docs/SEARCH.md.
// Everything here has to be true of the app today. Change `updated` when the text of a page changes.

import { PUBLIC_PAGES } from '../src/lib/addresses.ts'

const SITE = 'https://5aside.site'
const PRICE = 'Criar e preparar é grátis. Só pagas para publicar: €10 até 10 equipas, e mais €1 por cada 2 equipas extra, até 32.'

interface Question {
  q: string
  a: string
}

interface Page {
  path: (typeof PUBLIC_PAGES)[number]
  title: string
  description: string
  updated: string
  h1: string
  body: string
  questions: Question[]
}

const image = (name: string, alt: string, width = 390, height = 640) =>
  `<img src="/imagens/${name}.webp" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async">`

const start = (text: string, href = '/') => `<p><a class="button" href="${href}">${text}</a></p>`

const groupGames: Page = {
  path: '/futebol-5',
  title: 'App para organizar futebol 5 com amigos | 5aside',
  description: 'Marca o jogo, vê quem vai, faz equipas equilibradas e divide o preço do campo. A 5aside é uma app em português para o futebol 5 entre amigos.',
  updated: '2026-12-28',
  h1: 'Organiza os jogos de futebol 5 do teu grupo',
  body: `
<p class="lead">A 5aside é uma app em português para quem joga futebol 5 com os amigos. Marcas o jogo, cada um responde se vai, e a app lembra quem falta responder, faz equipas equilibradas e mostra quem já pagou o campo.</p>
${start('Criar a minha equipa')}
<p class="small">Por agora é grátis para as equipas. Abre no browser, no telemóvel ou no computador.</p>

<h2>Como funciona</h2>
<div class="beside">
<ol>
<li><strong>Cria a equipa</strong> e envia o link do convite pelo WhatsApp.</li>
<li><strong>Marca o jogo:</strong> dia, hora e campo. Se jogam todas as semanas, marcas só uma vez.</li>
<li><strong>Cada um responde</strong> Vou, Talvez ou Não vou. Quem se esquece recebe um lembrete.</li>
<li><strong>A app divide os jogadores</strong> em dois lados equilibrados, e o capitão muda o que quiser.</li>
<li><strong>No fim, as contas:</strong> quem pagou o campo regista o valor, e cada um vê quanto deve.</li>
</ol>
${image('jogo', 'Ecrã de um jogo na 5aside, com o dia, o campo, as respostas Vou, Talvez e Não vou, e quantos jogadores faltam')}
</div>

<h2>O que a app faz por ti</h2>
<h3>Saber quem vai</h3>
<p>O número de confirmados está sempre à vista. Qualquer pessoa da equipa pode levar um convidado, mesmo que ele não tenha conta. Se estiveres sem rede, respondes na mesma e a resposta segue quando voltares a ter.</p>
<h3>Encontrar quem falta</h3>
<p>Quando faltam jogadores, vês quem está «Aberto para jogo» perto do campo e envias um convite. É só para maiores de 18 anos, e ninguém vê a localização exata de ninguém.</p>
<div class="beside">
<div>
<h3>Fazer equipas equilibradas</h3>
<p>O capitão dá a cada jogador uma nota de 1 a 10, que só ele e o admin da equipa veem. A app usa as notas para fazer dois lados parecidos e separa os guarda-redes.</p>
<h3>Dividir o preço do campo</h3>
<p>A app divide o valor por quem jogou e mostra quem já pagou e quem falta. O dinheiro passa diretamente entre vocês: a 5aside nunca lhe toca.</p>
</div>
${image('equipas', 'Ecrã da 5aside com os jogadores divididos em duas equipas equilibradas')}
</div>
<h3>Decidir em conjunto</h3>
<p>Fazes uma sondagem para escolher o dia, o campo ou o jantar, e o resultado não se perde no meio das mensagens do grupo.</p>
<h3>Jogar contra outras equipas</h3>
<p>Envias um desafio por link ou procuras uma equipa perto. O resultado e os marcadores ficam guardados.</p>

<h2>Também queres organizar um torneio?</h2>
<p>Não precisas de ter equipa. Lê <a href="/organizar-torneio-futebol-5">como organizar um torneio de futebol 5</a>: formatos, número de jogos, horas de campo e regras.</p>
`,
  questions: [
    { q: 'Quanto custa a 5aside?', a: `Por agora, usar a 5aside com a tua equipa é grátis, e avisamos-te antes de haver qualquer cobrança. Nos torneios: ${PRICE.charAt(0).toLowerCase()}${PRICE.slice(1)}` },
    { q: 'Tenho de instalar alguma coisa?', a: 'Não. Abres 5aside.site no browser e entras com o teu email. Se quiseres um ícone no ecrã principal, instalas a app a partir do próprio site, no Android, no iPhone ou no computador.' },
    { q: 'Preciso de uma palavra-passe?', a: 'Não. Escreves o teu email e recebes um código de 6 dígitos para entrar.' },
    { q: 'Também dá para futebol 6, futebol 7 e futsal?', a: 'Dá. O capitão diz quantos jogadores são precisos em cada jogo, e cada um escolhe a sua posição de futebol ou de futsal.' },
    { q: 'E se eu não tiver equipa?', a: 'Podes ligar «Aberto para jogo» no teu perfil, e as equipas perto de ti podem convidar-te quando lhes faltar gente. Também podes criar um torneio.' },
  ],
}

const SLOT = 35 // 30 minutes and 5 of rest
const hours = (turns: number) => {
  const minutes = turns * SLOT - 5
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`
}

/** Matches and turns come from the app's own draw (private.tournament_fixtures and private.tournament_times), with the
    third-place match and the first two of each group going through: teams, format, matches, turns on 1 pitch and on 2. */
export const SIZES: [number, string, number, number, number][] = [
  [4, 'Liga', 6, 6, 3],
  [6, 'Liga', 15, 15, 8],
  [6, '2 grupos de 3', 10, 10, 6],
  [8, 'Eliminatórias', 8, 8, 5],
  [8, '2 grupos de 4', 16, 16, 9],
  [10, '2 grupos de 5', 24, 24, 13],
  [12, '4 grupos de 3', 20, 20, 11],
  [16, 'Eliminatórias', 16, 16, 9],
  [16, '4 grupos de 4', 32, 32, 17],
  [24, '8 grupos de 3', 40, 40, 21],
  [32, '8 grupos de 4', 64, 64, 33],
]

const tournament: Page = {
  path: '/organizar-torneio-futebol-5',
  title: 'Como organizar um torneio de futebol 5 | 5aside',
  description: 'Formatos, número de jogos, horas de campo e regras para um torneio de futebol 5 com 4 a 32 equipas. Com uma tabela para fazeres as contas.',
  updated: '2026-12-28',
  h1: 'Como organizar um torneio de futebol 5',
  body: `
<p class="lead">Para organizar um torneio de futebol 5 decides quatro coisas: quantas equipas entram, em que formato jogam, quantos campos tens e quanto dura cada jogo. Com 8 equipas em 2 grupos são 16 jogos: pouco mais de 9 horas num campo, ou 5 horas em dois.</p>
<p class="small">Atualizado em 28 de dezembro de 2026.</p>

<h2>1. Escolhe o formato</h2>
<ul>
<li><strong>Liga:</strong> todas as equipas jogam entre si. É o mais justo, e funciona bem até 6 equipas. A partir daí são muitos jogos.</li>
<li><strong>Eliminatórias:</strong> quem perde sai. É o mais rápido, mas metade das equipas faz um só jogo.</li>
<li><strong>Grupos e eliminatórias:</strong> cada equipa faz pelo menos dois ou três jogos, e o dia acaba com uma final. É a melhor escolha para a maioria dos torneios com 8 ou mais equipas.</li>
</ul>

<h2>2. Faz as contas aos jogos e às horas</h2>
<p>Numa liga, multiplica o número de equipas pelo mesmo número menos um, e divide por dois: 6 equipas fazem 6 × 5 ÷ 2 = 15 jogos. Em eliminatórias, o número de jogos é o de equipas menos um, mais o jogo do 3.º lugar.</p>
<p class="small">Jogos de 30 minutos com 5 de intervalo. Nos grupos, passam os dois primeiros. Inclui o jogo do 3.º lugar nas eliminatórias.</p>
<div class="scroll" role="region" aria-label="Jogos e horas de campo" tabindex="0">
<table>
<thead><tr><th scope="col">Equipas</th><th scope="col">Formato</th><th scope="col">Jogos</th><th scope="col">Com 1 campo</th><th scope="col">Com 2 campos</th></tr></thead>
<tbody>
${SIZES.map(([teams, format, matches, one, two]) => `<tr><td>${teams}</td><td>${format}</td><td>${matches}</td><td>${hours(one)}</td><td>${hours(two)}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
<p>Se passar de 9 ou 10 horas, usa mais um campo, encurta os jogos ou divide o torneio por dois dias.</p>

<h2>3. Combina as regras antes do primeiro jogo</h2>
<p>Quase todas as discussões num torneio vêm de regras que ninguém escreveu. Envia estas às equipas uns dias antes:</p>
<ul>
<li><strong>Pontos:</strong> 3 por vitória, 1 por empate e 0 por derrota.</li>
<li><strong>Desempate:</strong> diferença de golos, depois golos marcados, depois os jogos entre as equipas empatadas.</li>
<li><strong>Empate numa eliminatória:</strong> vai logo a penáltis, para não atrasar os jogos seguintes.</li>
<li><strong>Falta de comparência:</strong> quantos minutos se espera, e derrota por 3–0 a seguir.</li>
<li><strong>Jogadores:</strong> quantos suplentes, se as substituições são livres e se alguém pode jogar por duas equipas.</li>
<li><strong>Árbitro:</strong> quem apita. Se não houver dinheiro para um, uma equipa que esteja a descansar pode fazê-lo.</li>
</ul>

<h2>4. Trata das inscrições e dos prémios</h2>
<p>Soma o campo, os prémios e o árbitro, e divide pelas equipas. Por exemplo, 9 horas de campo a €50 são €450: com 8 equipas, dá cerca de €56 a cada uma, antes dos prémios. Recebe antes do dia, porque quem já pagou raramente falta. E pergunta no pavilhão se o seguro está incluído.</p>

<h2>5. No dia</h2>
<ul>
<li>Pede às equipas para chegarem 20 minutos antes do primeiro jogo.</li>
<li>Escreve cada resultado assim que o jogo acaba. É a classificação que mantém as equipas por lá.</li>
<li>Reserva o último horário para a final, sem mais jogos à mesma hora.</li>
</ul>

<h2>Ou deixa a app fazer essa parte</h2>
<div class="beside">
<div>
<p>Na 5aside escreves os nomes das equipas, e a app faz o sorteio e marca os jogos. No dia, escreves os resultados no telemóvel: a classificação atualiza-se e quem ganha passa à fase seguinte.</p>
<ul>
<li>Liga, eliminatórias, ou grupos e eliminatórias, com 2 a 32 equipas.</li>
<li>Um link de convite para cada equipa, que se aceita sem criar conta.</li>
<li>Uma página com jogos, resultados, classificação e prémios, que se abre sem conta.</li>
</ul>
<p>${PRICE}</p>
${start('Criar um torneio', '/torneios')}
</div>
${image('torneio', 'Página de um torneio na 5aside, com os jogos, os resultados e a classificação')}
</div>
<p>Queres só organizar os jogos do teu grupo? Vê <a href="/futebol-5">a app para o futebol 5 entre amigos</a>.</p>
`,
  questions: [
    { q: 'Quantos jogos tem um torneio com 8 equipas?', a: 'Com 2 grupos de 4, meias-finais, final e jogo do 3.º lugar, são 16 jogos. Só com eliminatórias são 8. Numa liga, em que todos jogam contra todos, são 28.' },
    { q: 'E se o número de equipas for ímpar?', a: 'Numa liga ou num grupo, descansa uma equipa em cada jornada. Em eliminatórias, algumas equipas passam à frente da primeira fase, por sorteio.' },
    { q: 'Quanto deve durar cada jogo?', a: 'Entre 20 e 30 minutos funciona bem num torneio de um dia. Com jogos de 20 minutos, 8 equipas em 2 grupos acabam em menos de 7 horas num só campo.' },
    { q: 'As equipas precisam de conta na 5aside?', a: 'Não. Cada equipa aceita o convite com um toque e um nome, e qualquer pessoa com o link vê a página do torneio. Só quem organiza precisa de conta.' },
    { q: 'Os jogadores pagam a inscrição na 5aside?', a: 'Não. As equipas pagam a quem organiza, como combinarem. A 5aside nunca recebe esse dinheiro.' },
  ],
}

export const PAGES = [groupGames, tournament]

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

export function pageHtml(page: Page, fonts: Fonts) {
  const url = SITE + page.path
  const org = { '@type': 'Organization', name: '5aside', url: `${SITE}/`, logo: `${SITE}/pwa-512x512.png` }
  return `<!doctype html>
<html lang="pt-PT">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.title}</title>
<meta name="description" content="${page.description}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0B0E13">
<meta property="og:type" content="article">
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
@font-face{font-family:Titles;src:url(${fonts.titles}) format("woff2");font-weight:700;font-display:swap}${STYLE}</style>
${data({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Article', headline: page.h1, description: page.description, inLanguage: 'pt-PT', url, image: `${SITE}/imagens/partilha.jpg`, dateModified: page.updated, author: org, publisher: org },
    { '@type': 'FAQPage', url, inLanguage: 'pt-PT', mainEntity: page.questions.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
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
<section class="faq">
<h2>Perguntas frequentes</h2>
${page.questions.map(({ q, a }) => `<h3>${q}</h3>\n<p>${a}</p>`).join('\n')}
</section>
</main>
<footer>
<a href="/">Abrir a 5aside</a>
${PAGES.map((x) => `<a href="${x.path}">${x === groupGames ? 'Futebol 5 com amigos' : 'Organizar um torneio'}</a>`).join('\n')}
</footer>
</body>
</html>
`
}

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

- Para equipas: marcar jogos e treinos, responder quem vai, lembretes, sondagens, equipas equilibradas, dividir o preço do campo, encontrar jogadores perto e jogar contra outras equipas. Por agora é grátis, e quem usa é avisado antes de haver qualquer cobrança.
- Para torneios: liga, eliminatórias, ou grupos e eliminatórias, com 2 a 32 equipas. ${PRICE} Não é preciso ter equipa.
- A 5aside nunca recebe o dinheiro do campo nem o das inscrições: só mostra quem já pagou o campo.
- Também serve para futebol 6, futebol 7 e futsal.

## Páginas

${PAGES.map(({ path, h1, description }) => `- [${h1}](${SITE}${path}): ${description}`).join('\n')}
- [Entrar ou criar conta](${SITE}/)
`
