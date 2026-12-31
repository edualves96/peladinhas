import { euros, MAX_TEAMS, MIN_PLACES, tournamentCents } from '../../src/lib/prices.ts'
import { image, start, updatedOn, type Page } from '../page.ts'

export const PRICE = `Criar e preparar é grátis. Só pagas para publicar: ${euros(tournamentCents(MIN_PLACES))} até ${MIN_PLACES} equipas, e mais ${euros(tournamentCents(MIN_PLACES + 2) - tournamentCents(MIN_PLACES))} por cada 2 equipas extra, até ${MAX_TEAMS}.`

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

const UPDATED = '2026-12-31'

export const tournament: Page = {
  path: '/organizar-torneio-futebol-5',
  label: 'Organizar um torneio',
  kind: 'Article',
  title: 'Como organizar um torneio de futebol 5 | 5aside',
  description: 'Formatos, número de jogos, horas de campo e regras para um torneio de futebol 5 com 4 a 32 equipas. Com uma tabela para fazeres as contas.',
  updated: UPDATED,
  h1: 'Como organizar um torneio de futebol 5',
  body: `
<p class="lead">Para organizar um torneio de futebol 5 decides quatro coisas: quantas equipas entram, em que formato jogam, quantos campos tens e quanto dura cada jogo. Com 8 equipas em 2 grupos são 16 jogos: pouco mais de 9 horas num campo, ou 5 horas em dois.</p>
${updatedOn(UPDATED)}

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
<li>Uma página com jogos, resultados, classificação, marcadores e prémios, que se abre sem conta.</li>
<li>Se quiseres, um lugar na lista de torneios da app: quem tem conta vê o que está a decorrer, o que vem a seguir, os resultados e quem marcou.</li>
<li>Os árbitros também podem escrever os resultados e quem marcou, no telemóvel deles. Tu escolhes se os nomes ficam à vista de todos.</li>
<li>Um sítio para apontares que equipas já te pagaram a inscrição. O dinheiro nunca passa pela 5aside.</li>
<li>As equipas que usam a 5aside podem ter lá os jogos: cada jogador diz se vai e recebe os lembretes.</li>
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
    { q: 'As equipas precisam de conta na 5aside?', a: 'Não. Cada equipa aceita o convite com um toque e um nome, e qualquer pessoa com o link vê a página do torneio. Só precisa de conta quem organiza ou escreve resultados.' },
    { q: 'Os jogadores pagam a inscrição na 5aside?', a: 'Não. As equipas pagam a quem organiza, como combinarem. A 5aside nunca recebe esse dinheiro.' },
  ],
}
