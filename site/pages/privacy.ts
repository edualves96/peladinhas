import { mailto, updatedOn, type Page } from '../page.ts'

/** Who answers for the data, as the owner wants it public. Nothing goes live while it's empty. */
const OWNER = '5aside Team'
if (!OWNER && process.env.CI) throw new Error('site/pages/privacy.ts: write the name of who answers for the data before going live')

const UPDATED = '2027-01-01'

const out = (href: string, text: string) => `<a href="${href}" rel="noopener">${text}</a>`

// Only what the app does today, checked against the database (docs/PRIVACY.md says where each fact comes from).
// Change both when the app starts keeping something new, and before turning payments on.
export const privacy: Page = {
  path: '/privacidade',
  label: 'Privacidade',
  kind: 'WebPage',
  title: 'Privacidade: o que guardamos e quem vê | 5aside',
  description: 'Que dados a 5aside guarda, para que servem, quem os vê, onde ficam e como pedes para os ver ou apagar. Não vendemos dados.',
  updated: UPDATED,
  h1: 'Privacidade',
  body: `
<p class="lead">Guardamos o que é preciso para organizar os teus jogos e manter a app segura. Não vendemos dados, não mostramos anúncios personalizados e não usamos ferramentas que te sigam na internet.</p>
${updatedOn(UPDATED)}

<h2>Quem trata os teus dados</h2>
<p>A 5aside é um projeto pessoal, feito em Portugal. Quem responde pelos teus dados é a <strong>${OWNER || '[nome por preencher]'}</strong>. Para qualquer assunto: ${mailto('Os meus dados')}.</p>

<h2>O que guardamos e quem vê</h2>
<h3>A tua conta</h3>
<p>O email, para entrares e para os avisos importantes, e o nome e a posição que escolheres. As pessoas das tuas equipas veem o nome e a posição, mas não o email. O email do admin de uma equipa e o de quem organiza um torneio são vistos também por quem gere a 5aside, para tratar dos planos e dos torneios.</p>
<p>Por segurança, cada sessão aberta guarda o endereço IP e o browser ou telemóvel de onde entraste. Desaparece com a sessão.</p>
<h3>A vida da equipa</h3>
<p>Os jogos, quem vai, quem levou convidados, as respostas às sondagens, os lados de cada jogo, os marcadores e as contas do campo: quem pagou, quanto e quem falta. Toda a equipa vê isto. Num jogo entre equipas, a outra equipa vê o nome da tua, o nome do capitão, quantos vão, o resultado e quem marcou.</p>
<h3>A nota do capitão</h3>
<p>O capitão pode dar uma nota de 1 a 10 a cada jogador, para fazer equipas equilibradas. Na app, só o capitão e o admin da equipa a veem.</p>
<h3>A tua zona, só se quiseres</h3>
<p>Se ligares «Aberto para jogo», guardamos o nome da zona e um ponto aproximado, com cerca de 1 km de margem. Não é a tua morada. Quem procura jogadores vê o teu nome, a posição, quantos jogos fizeste e uma distância como «2 a 5 km», nunca o ponto no mapa. É só para maiores de 18 anos. Desligas quando quiseres e deixas de aparecer; em «Apagar a minha zona», apagas também o ponto.</p>
<p>Uma equipa que procura adversários também guarda uma zona aproximada. E guardamos os últimos sítios onde cada pessoa procurou, para ninguém usar as procuras para descobrir onde alguém mora.</p>
<h3>O teu telefone, só se quiseres</h3>
<p>O capitão e o admin podem juntar um número para um jogo contra outra equipa. Só o capitão e o admin da outra equipa o veem, desde que o jogo é aceite até ao dia seguinte.</p>
<h3>Notificações</h3>
<p>Se as ligares, guardamos o endereço que o teu browser nos dá para as enviar. As notificações dentro da app apagam-se ao fim de 60 dias.</p>
<h3>Torneios</h3>
<p>A página de um torneio publicado é aberta a quem tiver o link: nome, campo, equipas, jogos e resultados. Pedimos aos motores de busca que não a mostrem. Se quem organiza quiser, o torneio aparece também na lista de torneios da app, que só vê quem tem conta: com o campo, os dias, as equipas, os resultados e, se os nomes estiverem à vista de todos, quem marcou. Quem recebe um convite vê o nome do organizador. Quem aceita sem conta deixa só o nome que escreve, e o organizador vê-o.</p>
<p>Quem organiza pode escrever o nome ou o número de quem marca, e escolhe se toda a gente os vê na página. Se houver jogadores com menos de 18 anos, os nomes começam escondidos: só os vê quem organiza e quem ajuda com os resultados. Se ajudares num torneio, por exemplo como árbitro, o organizador vê o teu nome e os resultados que escreveste.</p>
<p>Quem organiza pode apontar que equipas já lhe pagaram a inscrição. Só quem organiza vê a lista toda. Quem aceitou o convite, e o capitão e o admin da equipa, veem apenas a parte da sua. Se puseres os jogos do torneio na tua equipa da 5aside, o organizador não fica a saber quem vai nem vê as contas.</p>

<h3>The Coach, só se o usares</h3>
<p>The Coach é um ajudante com inteligência artificial, só para maiores de 18 anos. Quando lhe escreves, vão para a Anthropic, a empresa que faz a IA: o que escreveste e as respostas dele, os nomes das tuas equipas e o que és em cada uma, o campo, a hora e o preço do costume, os próximos jogos, os que falta dividir e, se és admin, até quando está pago o plano. Não vão o teu nome, o teu email nem os nomes dos outros jogadores, a não ser que os escrevas. Por isso, não escrevas palavras-passe nem dados de outras pessoas.</p>
<p>Guardamos a conversa durante 30 dias, para vermos se The Coach responde bem e quanto custa. Quem gere a 5aside pode lê-la. Não lhe aparecem o teu nome nem o teu email, mas pode aparecer o nome da tua equipa, e o que escreveres. A conversa fica ligada à tua conta só para desaparecer com ela. No teu telemóvel não fica nada: a conversa sai do ecrã quando fechas a app.</p>
<p>Guardamos também que disseste ter 18 anos ou mais e quantas mensagens mandaste em cada dia, por causa do limite diário.</p>

<h2>Se não tens conta</h2>
<p>Alguém de uma equipa pode escrever o teu nome como convidado de um jogo. Num torneio, podem escrever o da tua equipa, ou o teu se marcares um golo. Quem organiza pode corrigir ou apagar o teu nome, mesmo depois de o torneio acabar. Se preferires, escreve-nos e tratamos disso. No <a href="/sorteio-de-equipas">sorteio de equipas</a>, os nomes ficam no teu browser e nunca chegam até nós.</p>

<h2>O que fica no teu telemóvel ou computador</h2>
<p>A sessão, para não entrares de cada vez, e uma cópia dos teus jogos, para a app abrir sem rede. É preciso para a app funcionar. Não há cookies de publicidade nem de estatística.</p>

<h2>Porque o podemos fazer</h2>
<ul>
<li><strong>Para te dar a app que pediste:</strong> conta, equipas, jogos, contas do campo e torneios.</li>
<li><strong>Porque disseste que sim:</strong> a zona, o telefone, as notificações e as conversas com The Coach. Podes mudar de ideias quando quiseres.</li>
<li><strong>Para proteger a app e quem a usa:</strong> limites às procuras e registos técnicos contra abusos.</li>
</ul>

<h2>Empresas que nos ajudam</h2>
<ul>
<li><strong>Supabase:</strong> a base de dados, que está na Irlanda.</li>
<li><strong>Cloudflare:</strong> entrega o site. Tal como a Supabase, recebe o endereço IP de quem o abre, o que acontece em qualquer site.</li>
<li><strong>Resend:</strong> envia os emails, como o do código para entrar. Guarda os registos de envio nos Estados Unidos.</li>
<li><strong>Anthropic:</strong> responde quando escreves a The Coach. ${out('https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data', 'Apaga as conversas em 30 dias')}, ou guarda-as até 2 anos se os sistemas de segurança dela as marcarem como abuso (e a classificação que lhes deram, até 7 anos). Não as usa para treinar a IA.</li>
<li><strong>Google, Apple, Mozilla ou Microsoft:</strong> entregam as notificações, conforme o teu browser.</li>
<li><strong>OpenFreeMap e Photon:</strong> o mapa e a procura de moradas. Quando os usas, recebem o teu endereço IP e o que procuras, mas não quem és na 5aside.</li>
</ul>
<p>A Supabase, a Cloudflare, a Resend e a Anthropic trabalham também fora da União Europeia. Nesses casos, os dados seguem com as cláusulas de proteção aprovadas pela Comissão Europeia.</p>

<h2>Durante quanto tempo</h2>
<p>Enquanto tiveres conta. As conversas com The Coach apagam-se antes, ao fim de 30 dias. Quando apagamos a conta, desaparecem o email, a posição, as respostas, os votos, a nota, a zona, o telefone, as notificações e essas conversas. O teu nome pode continuar escrito nas contas de jogos já divididas, em torneios que organizaste ou em que aceitaste um convite, e no registo dos planos que pediste, porque fazem falta às outras pessoas ou às contas da 5aside. Se também o quiseres tirar daí, diz-nos. Os registos técnicos das empresas acima, como os dos emails enviados, apagam-se nos prazos de cada uma.</p>

<h2>Os teus direitos</h2>
<p>Podes pedir uma cópia dos teus dados, corrigi-los, apagá-los, levá-los para outro sítio, ou opor-te a que os usemos. É grátis, e respondemos no prazo de um mês.</p>
<ul>
<li><strong>Corrigir:</strong> o nome e a posição mudam-se na app, em Perfil.</li>
<li><strong>Apagar a conta ou pedir uma cópia:</strong> ${mailto('Apagar a minha conta', 'escreve-nos')} do email com que entras na app. Se és admin ou capitão de uma equipa, ou tens um torneio por acabar, combinamos primeiro como fica.</li>
<li><strong>Reclamar:</strong> se achares que não tratámos bem os teus dados, podes queixar-te à ${out('https://www.cnpd.pt/', 'Comissão Nacional de Proteção de Dados')}.</li>
</ul>

<h2>Se isto mudar</h2>
<p>Atualizamos esta página e a data lá em cima. Se for uma mudança importante, avisamos-te na app antes.</p>
`,
}
