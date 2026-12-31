import { euros, MONTH_CENTS, PACK_CENTS, PLACES_PER_PACK, TEAM_SIZES, TOURNAMENT_SIZES, TRIAL_DAYS } from '../../src/lib/prices.ts'
import { mailto, start, updatedOn, whatsapp, type Page } from '../page.ts'
import { PRICE } from './tournament.ts'

const MONTH = euros(MONTH_CENTS)

export const TEAM_PRICE = `Os primeiros ${TRIAL_DAYS} dias são grátis. Depois são ${MONTH} por mês, pela equipa toda.`

const table = (what: string, unit: string, name: string, rows: [number, number][]) => `<div class="scroll prices"><table>
<thead><tr><th scope="col">${what}</th><th scope="col">${unit}</th></tr></thead>
<tbody>
${rows.map(([count, cents]) => `<tr><td>Até ${count} ${name}</td><td>${euros(cents)}</td></tr>`).join('\n')}
</tbody>
</table></div>`

const UPDATED = '2026-12-31'

export const prices: Page = {
  path: '/precos',
  label: 'Preços',
  kind: 'WebPage',
  title: 'Preços para equipas e torneios de futebol 5 | 5aside',
  description: 'Quanto custa a 5aside: gerir uma equipa de futebol 5, ter mais pessoas na equipa e organizar um torneio. Os primeiros 15 dias da equipa são grátis.',
  updated: UPDATED,
  h1: 'Preços',
  style: '.prices{max-width:420px}.prices th:last-child,.prices td:last-child{text-align:right}.prices td:last-child{font-weight:700}',
  body: `
<p class="lead">Gerir uma equipa custa ${MONTH} por mês, pela equipa toda, e os primeiros ${TRIAL_DAYS} dias são grátis. Publicar um torneio custa a partir de ${euros(TOURNAMENT_SIZES[0]!.cents)}, uma só vez.</p>
${start(`Experimentar ${TRIAL_DAYS} dias grátis`)}
<p class="small">Entras com o teu email e um código que te enviamos. Não pedimos dados de pagamento.</p>

<h2>Equipa</h2>
<p>É um preço pela equipa toda, e não por pessoa. Inclui jogos e treinos, respostas, lembretes, sondagens, equipas equilibradas e as contas do campo. Cada ${PLACES_PER_PACK} lugares a mais custam ${euros(PACK_CENTS)} por mês.</p>
${table('Pessoas na equipa', 'Por mês', 'pessoas', TEAM_SIZES.map((x) => [x.people, x.cents]))}
<ul>
<li><strong>Quem paga é o admin da equipa,</strong> que pode dividir o valor por todos na app.</li>
<li><strong>Nada se renova sozinho.</strong> O admin paga os meses que quiser, e recebe um aviso antes de acabarem.</li>
<li><strong>Os ${TRIAL_DAYS} dias grátis</strong> são uma vez por pessoa que cria uma equipa.</li>
</ul>

<h2>Torneio</h2>
<p>${PRICE} Não precisas de ter equipa.</p>
${table('Equipas no torneio', 'Uma vez', 'equipas', TOURNAMENT_SIZES.map((x) => [x.teams, x.cents]))}
<ul>
<li><strong>Pagas uma vez, por torneio.</strong> Tens 6 meses para o jogar, e depois a página continua à vista.</li>
<li><strong>Precisas de mais equipas depois de publicar?</strong> Pagas só a diferença, antes do primeiro jogo.</li>
<li><strong>As equipas que entram não pagam nada à 5aside.</strong> Se houver inscrição, pagam-na a quem organiza.</li>
</ul>
<p>Lê <a href="/organizar-torneio-futebol-5">como organizar um torneio de futebol 5</a>.</p>

<h2>Como se paga</h2>
<p>Ainda não se paga dentro da app. Pedes a ativação na app, falamos contigo por email${whatsapp()} para combinar o pagamento, e a seguir ativamos.</p>
<p>São preços finais: não se acrescenta IVA.</p>
<p>Para um reembolso, fala com a equipa da 5aside: ${mailto('Reembolso')}${whatsapp()}.</p>
${updatedOn(UPDATED)}
`,
  questions: [
    { q: 'Tenho de pagar para entrar numa equipa?', a: 'À 5aside, não. Quem paga é o admin da equipa, que pode dividir o valor convosco.' },
    { q: 'O que acontece se a equipa não pagar?', a: 'Tem mais 3 dias com tudo a funcionar, e depois fica em pausa: continuam a ver tudo, mas não marcam jogos novos nem respondem. Nada é apagado, e volta tudo quando o admin pagar.' },
    { q: 'O preço do campo está incluído?', a: 'Não. O campo pagam vocês, como até agora. A app divide o valor e mostra quem já pagou, mas nunca recebe esse dinheiro.' },
    { q: 'Há alguma coisa grátis e sem conta?', a: 'O sorteio de equipas: escreves os nomes e recebes equipas equilibradas.' },
  ],
}
