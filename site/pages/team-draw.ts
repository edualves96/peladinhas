import { start, type Page } from '../page.ts'

export const teamDraw: Page = {
  path: '/sorteio-de-equipas',
  label: 'Sorteio de equipas',
  kind: 'WebApplication',
  title: 'Sorteio de equipas de futebol equilibradas | 5aside',
  description: 'Escreve ou cola os nomes e recebe 2, 3 ou 4 equipas equilibradas. Grátis, sem conta, e envias as equipas para o WhatsApp com um toque.',
  updated: '2026-12-28',
  h1: 'Sorteio de equipas de futebol',
  script: 'draw.ts',
  style: `
form{margin:0 0 14px}
fieldset{margin:18px 0 0;padding:0;border:0}
legend,.label{display:block;margin:0 0 6px;padding:0;color:#f1f3f6;font-size:15px;font-weight:600}
textarea{display:block;width:100%;min-height:230px;padding:12px 14px;border:1px solid #6b7688;border-radius:12px;background:#151a21;color:#f1f3f6;font:inherit;resize:vertical}
textarea::placeholder{color:#8a94a5}
.hint{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 14px;margin:6px 0 0;color:#98a2b3;font-size:14px}
.choices{display:flex;gap:8px}
.choices label{position:relative;flex:1;max-width:110px}
.choices input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.choices span{display:flex;align-items:center;justify-content:center;min-height:48px;border:1px solid #6b7688;border-radius:12px;font-weight:700}
.choices input:checked+span{border-color:#c8f03c;background:#c8f03c;color:#0b0e13}
textarea:focus-visible,.choices input:focus-visible+span,summary:focus-visible,select:focus-visible,button:focus-visible,#equipas:focus-visible{outline:2px solid #c8f03c;outline-offset:3px}
details{margin:18px 0;border:1px solid #262d38;border-radius:14px;background:#151a21}
summary{padding:13px 14px;color:#f1f3f6;font-size:15px;font-weight:600;cursor:pointer}
details p{margin:0;padding:0 14px 12px;font-size:14px}
.players{margin:0;padding:0;list-style:none}
.players li{display:flex;align-items:center;gap:10px;margin:0;padding:6px 14px;border-top:1px solid #262d38}
.players .who{flex:1;min-width:0;overflow:hidden;color:#f1f3f6;text-overflow:ellipsis;white-space:nowrap}
.players label{display:flex;align-items:center;gap:6px;min-height:44px;font-size:14px}
.players input{width:20px;height:20px;accent-color:#c8f03c}
select{min-height:44px;padding:0 8px;border:1px solid #6b7688;border-radius:10px;background:#1e252f;color:#f1f3f6;font:inherit;font-size:15px}
button{font:inherit;cursor:pointer}
button.button{border:0}
.plain{min-height:48px;padding:8px 18px;border:1px solid #6b7688;border-radius:12px;background:none;color:#f1f3f6;font-weight:600}
.plain:hover{border-color:#98a2b3}
.wide{justify-content:center;width:100%}
.error{margin:12px 0 0;color:#ffb4a8;font-size:15px}
.teams{display:grid;gap:12px;margin:0 0 16px}
.teams section{padding:14px 16px;border:1px solid #262d38;border-radius:14px;background:#151a21}
.teams h3{margin:0 0 8px;font:700 24px/1.1 Titles,system-ui,sans-serif}
.teams ul{margin:0;padding:0;list-style:none}
.teams li{margin:0;padding:5px 0;overflow-wrap:anywhere;color:#f1f3f6}
.teams small{color:#98a2b3;font-size:13px}
.after{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
[hidden]{display:none!important}
@media (min-width:560px){.teams{grid-template-columns:1fr 1fr}.wide{width:auto}}
`,
  body: `
<p class="lead">Escreve quem vai jogar, um nome por linha, ou cola a lista do WhatsApp. Recebes as equipas num toque, sem criar conta.</p>
<noscript><p>Para fazer o sorteio, liga o JavaScript no teu browser.</p></noscript>
<form id="sorteio">
<label class="label" for="nomes">Quem vai jogar?</label>
<textarea id="nomes" autocomplete="off" autocapitalize="words" spellcheck="false" aria-describedby="conta" placeholder="João (GR)&#10;Rui&#10;Zé Pedro&#10;Miguel"></textarea>
<p class="hint" id="conta"><span>Junta (GR) aos guarda-redes.</span><span id="quantos" role="status"></span></p>
<fieldset>
<legend>Quantas equipas?</legend>
<div class="choices">
<label><input type="radio" name="equipas" value="2" checked><span>2</span></label>
<label><input type="radio" name="equipas" value="3"><span>3</span></label>
<label><input type="radio" name="equipas" value="4"><span>4</span></label>
</div>
</fieldset>
<details id="niveis" hidden>
<summary>Equilibrar por nível (opcional)</summary>
<p>Dá um nível de 1 a 5 a cada jogador, em que 5 é o mais forte. Os níveis não aparecem nas equipas nem na mensagem.</p>
<ul class="players" id="jogadores"></ul>
</details>
<p style="margin-top:18px"><button class="button wide" type="submit">Fazer as equipas</button></p>
<p class="error" id="erro" role="alert" hidden></p>
</form>
<div id="resultado" hidden>
<h2 id="equipas" tabindex="-1">As equipas</h2>
<div class="teams" id="lista"></div>
<p class="after"><a class="button" id="whatsapp" href="https://wa.me/" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>
<button class="plain" type="button" id="outra">Baralhar outra vez</button>
<button class="plain" type="button" id="copiar">Copiar</button></p>
</div>
<p class="small">Os nomes ficam no teu telemóvel ou computador. Não os guardamos nem os recebemos.</p>

<h2>Como é feito o sorteio</h2>
<ol>
<li><strong>Primeiro os guarda-redes:</strong> um para cada equipa, enquanto houver.</li>
<li><strong>Depois os outros:</strong> cada jogador vai para a equipa que está mais fraca nesse momento.</li>
<li><strong>No fim, trocas:</strong> se trocar dois jogadores deixar as equipas mais parecidas, trocam.</li>
</ol>
<p>Sem níveis, todos contam o mesmo e o resultado é um sorteio simples. Com níveis, as equipas ficam com médias parecidas. Se o número não der certo, uma equipa fica com mais um jogador, que roda.</p>

<h2>Jogam todas as semanas?</h2>
<p>Na 5aside não escreves os nomes: cada um responde se vai, e a app faz as equipas com quem confirmou. O capitão guarda as notas de uma semana para a outra, e só ele e o admin da equipa as veem. Lê <a href="/futebol-5">como organizar os jogos do teu grupo</a>.</p>
${start('Criar a minha equipa')}
`,
  questions: [
    { q: 'O sorteio de equipas é grátis?', a: 'É. Não precisas de conta, e não há limite de sorteios.' },
    { q: 'Posso colar a lista do WhatsApp?', a: 'Podes. O sorteio tira os números, os traços e os emojis do início de cada linha, e deixa de fora os títulos mais comuns, como «Quinta 21h». Antes do sorteio, confirma o número de jogadores por baixo da lista.' },
    { q: 'Quantos jogadores posso pôr?', a: 'Até 40, em 2, 3 ou 4 equipas. Dá para futebol 5, futebol 7, futsal ou futebol 11.' },
    { q: 'E se houver dois jogadores com o mesmo nome?', a: 'Não há problema: contam como duas pessoas. Para os distinguires nas equipas, junta o apelido.' },
    { q: 'Como faço equipas equilibradas?', a: 'Abre «Equilibrar por nível» e dá um nível de 1 a 5 a cada jogador. O sorteio separa os guarda-redes e procura a divisão em que as médias ficam mais próximas.' },
  ],
}
