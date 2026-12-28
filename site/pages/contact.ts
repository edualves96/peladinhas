import { mailto, type Page } from '../page.ts'

export const contact: Page = {
  path: '/contacto',
  label: 'Contacto',
  kind: 'WebPage',
  title: 'Contacto | 5aside',
  description: 'Fala com a 5aside por email: ajuda com a app, torneios, patrocínios e os teus dados pessoais.',
  updated: '2026-12-28',
  h1: 'Contacto',
  body: `
<p class="lead">Escreve para ${mailto('5aside')}. Quem lê e responde é uma pessoa.</p>

<h2>Preciso de ajuda com a app</h2>
<p>Diz-nos o que querias fazer, o que aconteceu e em que telemóvel ou computador. Uma imagem do ecrã ajuda muito. ${mailto('Ajuda com a app', 'Pedir ajuda')}</p>
<p>Nunca te pedimos o código de 6 dígitos com que entras. Não o envies a ninguém.</p>

<h2>Tenho um torneio ou um campo</h2>
<p>Lê <a href="/organizar-torneio-futebol-5">como organizar um torneio</a>, ou escreve-nos se tiveres dúvidas. ${mailto('Torneio', 'Perguntar sobre torneios')}</p>

<h2>Quero apoiar a 5aside, ou pedir apoio</h2>
<p>Os lugares que há para patrocinadores e para torneios estão na página de <a href="/patrocinios">patrocínios</a>.</p>

<h2>Os meus dados</h2>
<p>Para veres, corrigires ou apagares os teus dados, escreve do email com que entras na app. A página de <a href="/privacidade">privacidade</a> explica o que guardamos. ${mailto('Os meus dados', 'Pedir os meus dados')}</p>
`,
}
