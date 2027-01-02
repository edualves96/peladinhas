import { mailto, type Page } from '../page.ts'
import { SPONSORS, SUPPORTED, type Partner } from '../../src/lib/partners.ts'

/** Who's there, and always one open spot at the end. Whoever pays or helps in return for being here gets rel="sponsored". */
const spots = (partners: Partner[], open: string, subject: string, rel: string) => `<ul class="spots">
${[
  ...partners.map((x) => `<li>${x.logo ? `<img src="/imagens/${x.logo}" alt="" loading="lazy">` : ''}<a href="${x.url}" rel="${rel}">${x.name}</a><span>${x.text}</span></li>`),
  `<li class="open"><strong>Lugar livre</strong><span>${open}</span>${mailto(subject, 'Quero este lugar')}</li>`,
].join('\n')}
</ul>`

export const sponsors: Page = {
  path: '/patrocinios',
  label: 'Patrocínios',
  kind: 'WebPage',
  title: 'Patrocínios no futebol 5: apoia ou pede apoio | 5aside',
  description: 'Apoia a 5aside e mostra a tua marca a quem joga futebol 5, ou pede apoio para o teu torneio ou campo. Os lugares livres estão aqui.',
  updated: '2026-12-28',
  h1: 'Patrocínios',
  style: `
.spots{display:grid;gap:12px;margin:18px 0 20px;padding:0;list-style:none}
.spots li{display:flex;flex-direction:column;gap:6px;margin:0;padding:18px;border:1px solid #262d38;border-radius:12px;background:#151a21}
.spots li>a{font-weight:700}
.spots .open{border:1px dashed #6b7688;background:none}
.spots .open strong{font:700 28px/1.1 Titles,system-ui,sans-serif}
.spots .open a{display:inline-flex;align-items:center;align-self:flex-start;min-height:44px}
.spots img{width:auto;max-width:180px;max-height:56px;margin:0 0 6px;border:0;border-radius:0}
@media (min-width:560px){.spots{grid-template-columns:1fr 1fr}}
`,
  body: `
<p class="lead">A 5aside é feita para quem joga futebol 5 com os amigos. Esta página é das marcas que a ajudam e dos torneios e campos que ela apoia.</p>

<h2>Quem apoia a 5aside</h2>
<p>Para lojas, marcas, cafés, clínicas e campos que querem chegar a quem joga.</p>
${spots(SPONSORS, 'O teu nome, o teu logótipo e um link para o teu site.', 'Quero patrocinar a 5aside', 'sponsored noopener')}
<h3>O que recebe um patrocinador</h3>
<ul>
<li>Um lugar nesta página, com o logótipo, uma frase e um link.</li>
<li>O nome no fundo das páginas públicas da 5aside, onde diz «Com o apoio de».</li>
<li>O nome na página de entrada, antes de alguém iniciar sessão.</li>
</ul>
<p>Quem patrocina aparece sempre identificado como patrocinador. Não recebe nomes, emails nem outros dados de quem usa a app.</p>

<h2>Torneios e campos que a 5aside apoia</h2>
<p>Para quem organiza um torneio, ou tem um campo onde se joga futebol 5.</p>
${spots(SUPPORTED, 'O teu torneio ou o teu campo, com o sítio, a data e um link.', 'Quero apoio para um torneio ou campo', 'noopener')}
<h3>O que pedimos em troca</h3>
<p>Que as equipas saibam que a 5aside apoia: por exemplo, o nome no cartaz ou um cartão com o código QR no balcão. O apoio combina-se caso a caso, conforme o torneio e o sítio.</p>

<h2>Como funciona</h2>
<ol>
<li><strong>Escreve-nos</strong> para ${mailto('Patrocínios')} e diz quem és, onde ficas e o que tens em mente.</li>
<li><strong>Combinamos por email</strong> o que cada um dá, durante quanto tempo e a que preço, se houver.</li>
<li><strong>Entras na página</strong> depois de veres e aprovares o texto e o logótipo.</li>
</ol>
<p>Ainda não tens o torneio marcado? Começa por <a href="/organizar-torneio-futebol-5">escolher o formato e fazer as contas às horas de campo</a>.</p>
`,
}
