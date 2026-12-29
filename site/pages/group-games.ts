import { image, start, type Page } from '../page.ts'
import { PRICE } from './tournament.ts'

export const groupGames: Page = {
  path: '/futebol-5',
  label: 'Futebol 5 com amigos',
  kind: 'Article',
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
