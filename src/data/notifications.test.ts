import { describe, expect, it } from 'vitest'
import { alertPath, alertText, type AlertPayload } from '../../supabase/functions/send-notifications/messages'
import { nextReminder, type GameVM } from './games'

// Thursday 24 December at 21:00 in Lisbon, answers until the day before.
const game: AlertPayload = {
  team: 'Quintas FC', kind: 'game', venue: 'Campo do Bairro', starts_at: '2026-12-24T21:00:00+00:00', deadline: '2026-12-23T21:00:00+00:00', going: 7, min: 10, weekly: false,
}

describe('alertText', () => {
  it('says who a match is against', () => {
    const match = { ...game, opponent: 'Domingueiros' }
    expect(alertText('event_created', match).title).toBe('Quintas FC: novo jogo contra Domingueiros')
    expect(alertText('event_changed', { ...match, was_starts_at: '2026-12-23T21:00:00+00:00', was_venue: 'Campo do Bairro' }).title).toBe('Quintas FC: jogo contra Domingueiros mudou de dia')
    expect(alertText('event_cancelled', { ...match, by_opponent: true })).toEqual({
      title: 'Quintas FC: jogo contra Domingueiros cancelado',
      body: 'Era qui 24 dez, 21:00 · Campo do Bairro. Quem cancelou foi a outra equipa.',
    })
    expect(alertText('event_cancelled', match).body).toBe('Era qui 24 dez, 21:00 · Campo do Bairro.')
    expect(alertText('reminder_first', match)).toEqual({ title: 'Vais ao jogo de qui 24 dez?', body: 'Quintas FC × Domingueiros · 21:00. Responde até qua 23 dez, 21:00.' })
  })

  it('tells captains and admins about challenges and changes', () => {
    const match = { ...game, opponent: 'Domingueiros' }
    expect(alertText('match_challenged', { team: 'Quintas FC', opponent: 'Domingueiros', kind: 'game', starts_at: game.starts_at, venue: game.venue, code: 'ABCD2345' })).toEqual({
      title: 'Desafio: Domingueiros × Quintas FC',
      body: 'Qui 24 dez, 21:00 · Campo do Bairro. Aceitas?',
    })
    expect(alertText('match_accepted', match)).toEqual({ title: 'Desafio aceite: Quintas FC × Domingueiros', body: 'Qui 24 dez, 21:00 · Campo do Bairro. O jogo já está nas duas equipas.' })
    expect(alertText('match_declined', match).title).toBe('Desafio recusado: Quintas FC × Domingueiros')
    const change = { ...match, new_starts_at: '2026-12-25T20:00:00+00:00', new_venue: 'Campo Novo' }
    expect(alertText('match_change_proposed', change)).toEqual({
      title: 'Pedido para mudar: Quintas FC × Domingueiros',
      body: 'Passava para sex 25 dez, 20:00 · Campo Novo. Está marcado para qui 24 dez, 21:00 · Campo do Bairro. Aceitas?',
    })
    expect(alertText('match_change_declined', change)).toEqual({
      title: 'Mudança recusada: Quintas FC × Domingueiros',
      body: 'Continua marcado para qui 24 dez, 21:00 · Campo do Bairro. O pedido era sex 25 dez, 20:00 · Campo Novo.',
    })
    // A match that was offered to several teams has no opponent until one accepts.
    expect(alertText('match_declined', { ...game, opponent: null })).toEqual({
      title: 'Quintas FC: ainda sem adversário para qui 24 dez',
      body: 'As equipas que desafiaste para as 21:00 não podem. Procura outras, ou manda o link a quem conheces.',
    })
    expect(alertText('challenge_taken', { team: 'Quintas FC', opponent: 'Domingueiros', kind: 'game', starts_at: game.starts_at, venue: game.venue, code: 'ABCD2345' })).toEqual({
      title: 'Desafio fechado: Domingueiros × Quintas FC',
      body: 'Outra equipa aceitou primeiro o jogo de qui 24 dez, 21:00. Fica para a próxima.',
    })
    expect(alertText('event_created', { ...game, opponent: null }).title).toBe('Quintas FC: novo jogo')
    expect(alertText('match_left', match).body).toContain('o jogo de qui 24 dez, 21:00 continua marcado')
  })

  it('announces a game', () => {
    expect(alertText('event_created', game)).toEqual({ title: 'Quintas FC: novo jogo', body: 'Qui 24 dez, 21:00 · Campo do Bairro. Vais?' })
    expect(alertText('event_created', { ...game, kind: 'training' }).title).toBe('Quintas FC: novo treino')
  })

  it('announces a weekly one with the right gender', () => {
    expect(alertText('event_created', { ...game, weekly: true })).toEqual({ title: 'Quintas FC: jogo todas as quintas', body: 'Começa qui 24 dez, 21:00 · Campo do Bairro. Vais?' })
    expect(alertText('event_created', { ...game, weekly: true, starts_at: '2026-12-26T10:00:00+00:00' }).title).toBe('Quintas FC: jogo todos os sábados')
  })

  it('says what changed, and how it was', () => {
    const was = { was_starts_at: game.starts_at, was_venue: game.venue }
    expect(alertText('event_changed', { ...game, ...was, starts_at: '2026-12-24T20:00:00+00:00' })).toEqual({
      title: 'Quintas FC: jogo mudou de hora', body: 'Agora: qui 24 dez, 20:00 · Campo do Bairro. Antes: 21:00. Confirma se vais.',
    })
    expect(alertText('event_changed', { ...game, ...was, starts_at: '2026-12-25T20:00:00+00:00', venue: 'Campo Novo' })).toEqual({
      title: 'Quintas FC: jogo mudou de dia e de campo', body: 'Agora: sex 25 dez, 20:00 · Campo Novo. Antes: qui 24 dez, 21:00 · Campo do Bairro. Confirma se vais.',
    })
    expect(alertText('event_changed', { ...game, ...was, kind: 'training', venue: 'Campo Novo' })).toEqual({
      title: 'Quintas FC: treino mudou de campo', body: 'Agora: qui 24 dez, 21:00 · Campo Novo. Antes: Campo do Bairro.',
    })
    expect(alertText('event_changed', { ...game, ...was, starts_at: '2026-12-25T21:00:00+00:00', weekly: true })).toEqual({
      title: 'Quintas FC: os jogos mudaram de dia', body: 'A partir de sex 25 dez, 21:00 · Campo do Bairro. Antes: qui 24 dez, 21:00. Confirma se vais.',
    })
  })

  it('asks for a vote, and asks again', () => {
    const poll: AlertPayload = { team: 'Quintas FC', question: 'Jantar da equipa: que dia?', closes_at: '2026-12-26T21:00:00+00:00' }
    expect(alertText('poll_created', poll)).toEqual({ title: 'Quintas FC: nova sondagem', body: 'Jantar da equipa: que dia? · Vota até sáb 26 dez, 21:00.' })
    expect(alertText('poll_reminder', poll)).toEqual({ title: 'Quintas FC: falta o teu voto', body: 'Jantar da equipa: que dia? · Fecha sáb 26 dez, 21:00.' })
    expect(alertText('poll_reminder_manual', poll).title).toBe('Quintas FC: estão à espera do teu voto')
  })

  it('says what someone owes for the pitch, and to whom', () => {
    const debt: AlertPayload = { team: 'Quintas FC', kind: 'game', starts_at: game.starts_at, payer: 'João', total_cents: 5000, amount_cents: 500, plays: true, guests: 0 }
    expect(alertText('expense_created', debt)).toEqual({ title: 'Quintas FC: deves €5 a João', body: 'Campo de qui 24 dez. Quando pagares, toca em «Já paguei».' })
    expect(alertText('expense_created', { ...debt, amount_cents: 834, guests: 1 })).toEqual({
      title: 'Quintas FC: deves €8,34 a João', body: 'Campo de qui 24 dez (tu + 1 convidado). Quando pagares, toca em «Já paguei».',
    })
    expect(alertText('expense_created', { ...debt, plays: false, guests: 2 }).body).toContain('(2 convidados)')
    expect(alertText('expense_reminder', debt)).toEqual({ title: 'Ainda deves €5 a João', body: 'Quintas FC · campo de qui 24 dez. Se já pagaste, toca em «Já paguei».' })
    expect(alertText('expense_reminder_manual', debt).title).toBe('Lembrete: deves €5 a João')
  })

  it('says what someone owes for the plan', () => {
    const debt: AlertPayload = { team: 'Quintas FC', kind: 'plan', starts_at: game.starts_at, payer: 'João', amount_cents: 250, plays: true, guests: 0, months: 3 }
    expect(alertText('expense_created', debt)).toEqual({ title: 'Quintas FC: deves €2,50 a João', body: 'Plano de 3 meses. Quando pagares, toca em «Já paguei».' })
    expect(alertText('expense_reminder', { ...debt, months: 1 }).body).toBe('Quintas FC · plano de 1 mês. Se já pagaste, toca em «Já paguei».')
    expect(alertText('expense_created', { ...debt, months: 0 }).body).toContain('Plano: lugares extra.')
  })

  it('tells the admin when the plan ends, always with the day', () => {
    const plan: AlertPayload = { team: 'Quintas FC', team_id: 'team-1', last_day: '2027-02-16', starts_at: '2027-02-13T09:00:00+00:00' }
    expect(alertText('plan_trial_ending', plan)).toEqual({
      title: 'Quintas FC: os dias grátis acabam a 16 fev',
      body: 'Para continuar são €10 por mês, pela equipa toda. Sem isso, ainda há 3 dias a funcionar e depois a equipa fica em pausa.',
    })
    expect(alertText('plan_ending', plan).title).toBe('Quintas FC: o plano acaba a 16 fev')
    expect(alertText('plan_paused', plan)).toEqual({
      title: 'Quintas FC: a equipa está em pausa', body: 'O plano acabou a 16 fev. Continuam a ver tudo e nada foi apagado. Paga para voltarem a marcar jogos e a responder.',
    })
    // In summer Portugal is an hour ahead of UTC, and the day is still the same.
    expect(alertText('plan_ending', { ...plan, last_day: '2027-07-31' }).title).toBe('Quintas FC: o plano acaba a 31 jul')
  })

  it('never says to pay where that is not possible', () => {
    const plan: AlertPayload = { team: 'Quintas FC', team_id: 'team-1', last_day: '2027-02-16', online: false }
    expect(alertText('plan_trial_ending', plan).body).toBe('Para continuar são €10 por mês, pela equipa toda. Pede a ativação na app. Sem isso, ainda há 3 dias a funcionar e depois a equipa fica em pausa.')
    expect(alertText('plan_ending', plan).body).toContain('Para continuar, pede mais meses na app.')
    expect(alertText('plan_paused', plan).body).toContain('Pede a ativação na app para voltarem a marcar jogos')
  })

  it('tells the Gestores what a team wants, and the admin when it is done', () => {
    const plan: AlertPayload = { team: 'Quintas FC', team_id: 'team-1', by: 'Ana', months: 3, packs: 1, cents: 3900, last_day: '2027-05-16' }
    expect(alertText('plan_requested', plan)).toEqual({ title: 'Quintas FC: pedem 3 meses, +5 lugares', body: 'Ana pediu o plano: €39. Combina o pagamento por email e depois ativa-o no painel.' })
    expect(alertText('plan_requested', { ...plan, months: 1, packs: 0 }).title).toBe('Quintas FC: pedem 1 mês')
    expect(alertText('plan_activated', plan)).toEqual({ title: 'Quintas FC: plano ativo até 16 mai', body: 'Ficou ativado: 3 meses, +5 lugares. Se quiseres, divide o valor pela equipa na app.' })
    expect(alertText('plan_activated', { ...plan, packs: 0, cents: 0 }).body).toBe('Ficou ativado: 3 meses.')
    expect(alertText('plan_activated', { ...plan, months: 0 }).title).toBe('Quintas FC: +5 lugares até 16 mai')
    expect(alertText('plan_activated', { ...plan, free: true }).title).toBe('Quintas FC: a equipa ficou grátis')
  })

  it('tells whoever paid that it was recorded for them', () => {
    expect(alertText('expense_created', { team: 'Quintas FC', kind: 'game', starts_at: game.starts_at, payer: 'João', total_cents: 5050 })).toEqual({
      title: 'Quintas FC: pagaste o campo de qui 24 dez', body: 'Ficou registado: €50,50. Confirma na app quando te pagarem.',
    })
  })

  it('says when a game is off, and back on', () => {
    expect(alertText('event_cancelled', game)).toEqual({ title: 'Quintas FC: jogo cancelado', body: 'Era qui 24 dez, 21:00 · Campo do Bairro.' })
    expect(alertText('event_restored', game).title).toBe('Quintas FC: afinal há jogo')
  })

  it('speaks of a day in a tournament, with one or more matches', () => {
    const day: AlertPayload = { ...game, tournament: 'Taça de Inverno', matches: 3, opponent: null }
    const one: AlertPayload = { ...day, matches: 1, opponent: 'Leões FC' }
    expect(alertText('event_created', day)).toEqual({ title: 'Quintas FC: Taça de Inverno', body: 'Qui 24 dez, 21:00 · Campo do Bairro · 3 jogos. Vais?' })
    expect(alertText('event_created', one)).toEqual({ title: 'Quintas FC: Taça de Inverno, contra Leões FC', body: 'Qui 24 dez, 21:00 · Campo do Bairro. Vais?' })
    // In a knockout, who comes next may not be known yet.
    expect(alertText('event_created', { ...one, opponent: null })).toEqual({ title: 'Quintas FC: Taça de Inverno', body: 'Qui 24 dez, 21:00 · Campo do Bairro. Vais?' })
    expect(alertText('event_created', { ...one, games: 5 })).toEqual({ title: 'Quintas FC: Taça de Inverno', body: '5 dias de jogos. O primeiro: qui 24 dez, 21:00 · Campo do Bairro. Vais?' })

    const was = { was_starts_at: '2026-12-24T20:30:00+00:00', was_venue: game.venue }
    expect(alertText('event_changed', { ...one, ...was })).toEqual({ title: 'Quintas FC: o jogo contra Leões FC mudou de hora', body: 'Taça de Inverno. Agora: qui 24 dez, 21:00 · Campo do Bairro. Antes: 20:30. Confirma se vais.' })
    expect(alertText('event_changed', { ...day, ...was, was_starts_at: game.starts_at, was_venue: 'Pavilhão' })).toEqual({ title: 'Quintas FC: os jogos mudaram de campo', body: 'Taça de Inverno. Agora: qui 24 dez, 21:00 · Campo do Bairro. Antes: Pavilhão.' })
    expect(alertText('event_changed', { ...one, ...was, was_starts_at: '2026-12-23T21:00:00+00:00', weekly: true })).toEqual({
      title: 'Quintas FC: os jogos mudaram de dia', body: 'Taça de Inverno. A partir de qui 24 dez, 21:00 · Campo do Bairro. Antes: qua 23 dez, 21:00. Confirma se vais.',
    })

    // After a new draw there may be nothing left on that day.
    expect(alertText('event_cancelled', { ...day, matches: 0 })).toEqual({ title: 'Quintas FC: jogo cancelado', body: 'Taça de Inverno. Era qui 24 dez, 21:00 · Campo do Bairro.' })
    expect(alertText('event_cancelled', { ...one, games: 2 })).toEqual({ title: 'Quintas FC: jogos cancelados', body: 'Taça de Inverno. Eram 2 dias de jogos. O primeiro era qui 24 dez, 21:00 · Campo do Bairro.' })
    expect(alertText('event_restored', one)).toEqual({ title: 'Quintas FC: afinal há jogo contra Leões FC', body: 'Taça de Inverno. Volta a estar marcado: qui 24 dez, 21:00 · Campo do Bairro.' })
    expect(alertText('event_restored', { ...one, games: 2 }).body).toBe('Taça de Inverno. 2 dias de jogos. O primeiro: qui 24 dez, 21:00 · Campo do Bairro.')

    expect(alertText('reminder_first', day)).toEqual({ title: 'Vais aos jogos de qui 24 dez?', body: 'Quintas FC · Taça de Inverno · 21:00. Responde até qua 23 dez, 21:00.' })
    expect(alertText('reminder_last', one)).toEqual({ title: 'Última chamada: vais ao jogo de qui 24 dez?', body: 'Quintas FC × Leões FC · Taça de Inverno · 21:00. Responde até qua 23 dez, 21:00.' })
    expect(alertText('reminder_manual', day)).toEqual({ title: 'Vais aos jogos de qui 24 dez?', body: 'Quintas FC · Taça de Inverno · 21:00. Estão à espera da tua resposta.' })
    expect(alertText('players_missing', day).title).toBe('Faltam 3 para o jogo de qui 24 dez')
    expect(alertText('player_invited', { ...day, by: 'Carla', each_cents: 500 })).toEqual({
      title: 'Quintas FC: falta gente para um torneio. Vais?', body: 'Taça de Inverno. Qui 24 dez, 21:00 · Campo do Bairro · 3 jogos · €5. Convite de Carla.',
    })
    // Once the team is out of the tournament, it's like any other game.
    expect(alertText('event_cancelled', game).body).toBe('Era qui 24 dez, 21:00 · Campo do Bairro.')
  })

  it('reminds, with the time answers close', () => {
    expect(alertText('reminder_first', game)).toEqual({ title: 'Vais ao jogo de qui 24 dez?', body: 'Quintas FC · 21:00. Responde até qua 23 dez, 21:00.' })
    expect(alertText('reminder_last', { ...game, deadline: game.starts_at })).toEqual({
      title: 'Última chamada: vais ao jogo de qui 24 dez?', body: 'Quintas FC · 21:00. Responde antes do início.',
    })
  })

  it('asks for the result of a match, and says how the two teams see it', () => {
    const match = { ...game, opponent: 'Domingueiros', us: 5, them: 3 }
    expect(alertText('result_missing', { ...game, opponent: 'Domingueiros' })).toEqual({ title: 'Como ficou? Quintas FC × Domingueiros', body: 'Fecha o jogo: escreve o resultado, quem jogou e quem marcou.' })
    expect(alertText('result_written', match)).toEqual({
      title: 'Resultado por confirmar: Quintas FC 5–3 Domingueiros',
      body: 'A outra equipa fechou o jogo de qui 24 dez. Confirma o resultado e vê se quem marcou está certo. Sem resposta em 48 horas, fica a contar.',
    })
    expect(alertText('result_disputed', { ...match, was_us: 6, was_them: 3 })).toEqual({
      title: 'Resultado por acertar: Quintas FC × Domingueiros',
      body: 'Para a outra equipa ficou 5–3. A tua escreveu 6–3. Fica por confirmar até dizerem o mesmo.',
    })
    expect(alertText('result_confirmed', match)).toEqual({ title: 'Resultado confirmado: Quintas FC 5–3 Domingueiros', body: 'Jogo de qui 24 dez. Já conta para as duas equipas.' })
  })

  it('counts who is missing', () => {
    expect(alertText('players_missing', game)).toEqual({ title: 'Faltam 3 para o jogo de qui 24 dez', body: 'Quintas FC · 21:00. 7 confirmados, mínimo 10.' })
    expect(alertText('players_missing', { ...game, going: 1, min: 2 })).toEqual({ title: 'Falta 1 para o jogo de qui 24 dez', body: 'Quintas FC · 21:00. 1 confirmado, mínimo 2.' })
  })

  it('invites a player from outside, with who asks and the price', () => {
    expect(alertText('player_invited', { ...game, by: 'Carla', each_cents: 500 })).toEqual({
      title: 'Quintas FC: falta gente para um jogo. Vais?', body: 'Qui 24 dez, 21:00 · Campo do Bairro · €5. Convite de Carla.',
    })
    expect(alertText('player_invited', { ...game, each_cents: 0 }).body).toBe('Qui 24 dez, 21:00 · Campo do Bairro.')
  })

  it('tells the team what the player answered, and the player when there is no place', () => {
    expect(alertText('invite_accepted', { ...game, player: 'Nuno' })).toEqual({ title: 'Nuno vai ao jogo de qui 24 dez', body: 'Quintas FC · 21:00. Aceitou o convite. 7 confirmados, mínimo 10.' })
    expect(alertText('invite_left', { ...game, going: 1, player: 'Nuno' })).toEqual({ title: 'Nuno já não vai ao jogo de qui 24 dez', body: 'Quintas FC · 21:00. 1 confirmado, mínimo 10.' })
    expect(alertText('invite_full', game)).toEqual({ title: 'Quintas FC: o jogo já está completo', body: 'Qui 24 dez, 21:00. Já não precisas de responder. Fica para a próxima.' })
    expect(alertText('invite_removed', game)).toEqual({ title: 'Quintas FC: já não estás na lista do jogo', body: 'Era qui 24 dez, 21:00. A equipa tirou-te da lista.' })
  })

  it('tells each player their side, and says when it changed', () => {
    expect(alertText('sides_confirmed', { ...game, side: 'bibs', changed: false })).toEqual({ title: 'Equipas feitas: jogas com colete', body: 'Quintas FC · jogo de qui 24 dez, 21:00.' })
    expect(alertText('sides_confirmed', { ...game, kind: 'training', side: 'no_bibs', changed: true })).toEqual({ title: 'Mudaste de equipa: agora jogas sem colete', body: 'Quintas FC · treino de qui 24 dez, 21:00.' })
  })

  it('tells the captain what the sides are missing', () => {
    expect(alertText('sides_outdated', { ...game, gone: ['Diogo'], no_side: [] })).toEqual({ title: 'As equipas do jogo de qui 24 dez precisam de um acerto', body: 'Quintas FC · 21:00. Já não vai: Diogo.' })
    expect(alertText('sides_outdated', { ...game, gone: ['Ana', 'Rui'], no_side: ['Carla', 'Eva', 'Zé'] }).body).toBe('Quintas FC · 21:00. Já não vão: Ana e Rui. Sem equipa: Carla, Eva e Zé.')
  })

  it('uses the time in Portugal, summer time included', () => {
    expect(alertText('event_created', { ...game, starts_at: '2026-07-10T23:30:00+00:00' }).body).toContain('Sáb 11 jul, 00:30')
  })

  it('opens the game, or the bell when there is none', () => {
    expect(alertPath('event_created', 'abc')).toBe('/jogo/abc')
    expect(alertPath('poll_created', null, 'xyz')).toBe('/sondagem/xyz')
    expect(alertPath('expense_created', null, null, 'pay')).toBe('/pagamentos/pay')
    expect(alertPath('plan_ending', null, null, null, 'team')).toBe('/plano/team')
    expect(alertPath('plan_activated', null, null, null, 'team')).toBe('/plano/team')
    expect(alertPath('match_challenged', null, null, null, undefined, 'ABCD2345')).toBe('/desafio/ABCD2345')
    expect(alertPath('challenge_taken', null, null, null, undefined, 'ABCD2345')).toBe('/desafio/ABCD2345')
    expect(alertPath('push_on', null)).toBe('/notificacoes')
  })

  it('tells captains and helpers what happens in a tournament', () => {
    // As the database writes them: the times come with its own kind of offset.
    const base: AlertPayload = { tournament: 'Taça de Verão', tournament_id: 't', page: 'ABCD2345EFGH', starts_at: '2027-02-07T10:00:00+00:00' }
    const match = { ...base, match_id: 'm', home: 'Tigres', away: 'Leões' }
    const next = { starts_at: '2027-02-07T11:10:00+00:00', pitch: 2, opponent: 'Águias' }

    expect(alertText('tournament_matches', { ...base, again: false, next })).toEqual({
      title: 'Taça de Verão: os jogos já estão marcados',
      body: 'Primeiro jogo da tua equipa: dom 7 fev, 11:10 · Campo 2, contra Águias.',
    })
    expect(alertText('tournament_matches', { ...base, again: true, next: { ...next, opponent: null } })).toEqual({
      title: 'Taça de Verão: os jogos foram marcados outra vez',
      body: 'Primeiro jogo da tua equipa: dom 7 fev, 11:10 · Campo 2.',
    })
    expect(alertText('tournament_matches', { ...base, page: undefined, again: false, helper: true }).body).toBe('Vê quando são. É aí que escreves os resultados e quem marcou.')

    const played = { ...match, home_goals: 3, away_goals: 2, home_pens: null, away_pens: null, no_show: null, left: false, corrected: false }
    expect(alertText('tournament_result', { ...played, next })).toEqual({ title: 'Tigres 3–2 Leões', body: 'Taça de Verão. Próximo jogo da tua equipa: dom 7 fev, 11:10 · Campo 2, contra Águias.' })
    expect(alertText('tournament_result', { ...played, away_goals: 3, home_pens: 4, away_pens: 2, corrected: true, next: null })).toEqual({
      title: 'Resultado corrigido: Tigres 3–3 Leões (4–2 nos penáltis)',
      body: 'Taça de Verão. Vê a página do torneio.',
    })
    expect(alertText('tournament_result', { ...played, away_goals: 0, no_show: 'away' }).body).toBe('Taça de Verão. A equipa Leões faltou. Vê a página do torneio.')
    expect(alertText('tournament_result', { ...played, away_goals: 0, no_show: 'away', left: true }).body).toBe('Taça de Verão. A equipa Leões desistiu do torneio. Vê a página do torneio.')

    const moved = { ...match, pitch: 1, was_pitch: 1, was_starts_at: '2027-02-07T09:00:00+00:00', back: false }
    expect(alertText('tournament_moved', moved)).toEqual({ title: 'Tigres × Leões: o jogo mudou de hora', body: 'Taça de Verão. Agora: dom 7 fev, 10:00 · Campo 1. Antes: 09:00.' })
    expect(alertText('tournament_moved', { ...moved, was_starts_at: '2027-02-06T10:00:00+00:00', was_pitch: 3 })).toEqual({
      title: 'Tigres × Leões: o jogo mudou de dia e de campo',
      body: 'Taça de Verão. Agora: dom 7 fev, 10:00 · Campo 1. Antes: sáb 6 fev, 10:00 · Campo 3.',
    })
    expect(alertText('tournament_moved', { ...moved, was_starts_at: moved.starts_at, back: true })).toEqual({
      title: 'Taça de Verão: afinal há Tigres × Leões',
      body: 'A equipa que tinha desistido continua. Dom 7 fev, 10:00 · Campo 1.',
    })

    expect(alertText('tournament_cancelled', { ...base, next_at: next.starts_at })).toEqual({ title: 'Taça de Verão: o torneio foi cancelado', body: 'O próximo jogo era dom 7 fev, 11:10. Já não se joga.' })
    expect(alertText('tournament_cancelled', { ...base, next_at: null }).body).toBe('Os jogos que faltavam já não se jogam.')
    expect(alertText('tournament_restored', { ...base, next_at: next.starts_at })).toEqual({ title: 'Taça de Verão: afinal há torneio', body: 'Continua dom 7 fev, 11:10. Vê na página quando joga a tua equipa.' })
    expect(alertText('tournament_restored', { ...base, next_at: null, helper: true }).body).toBe('Voltas a poder escrever os resultados.')

    // A captain's opens the page everyone sees. A helper's, where the results are written.
    expect(alertPath('tournament_result', null, null, null, undefined, undefined, 't', 'ABCD2345EFGH')).toBe('/torneio/ABCD2345EFGH')
    expect(alertPath('tournament_matches', null, null, null, undefined, undefined, 't')).toBe('/torneios/t')
  })

  it('tells the Gestores about a tournament, and the organiser when it is published', () => {
    const tournament = { tournament: 'Taça de Verão', tournament_id: 't', starts_at: '2026-12-28T12:00:00+00:00' }
    expect(alertText('tournament_requested', { ...tournament, by: 'Ana', places: 12, cents: 1100, more: false })).toEqual({
      title: 'Torneio Taça de Verão: pedem até 12 equipas',
      body: 'Ana quer publicar: €11. Combina o pagamento por email e depois publica-o no painel.',
    })
    expect(alertText('tournament_published', { ...tournament, places: 12, more: false, last_day: '2027-06-28' })).toEqual({
      title: 'Taça de Verão: o torneio está no ar',
      body: 'Manda o link da página a toda a gente. Dá para escrever resultados até 28 jun.',
    })
    expect(alertText('tournament_published', { ...tournament, places: 16, more: true, last_day: '2027-06-28' }).title).toBe('Taça de Verão: já cabem 16 equipas')
  })

  it('opens a request in the dashboard, because a Gestor is not in the team', () => {
    expect(alertPath('plan_requested', null, null, null, 'team')).toBe('/gestor/equipas/team')
    expect(alertPath('tournament_requested', null, null, null, undefined, undefined, 't')).toBe('/gestor/torneios/t')
    expect(alertPath('tournament_published', null, null, null, undefined, undefined, 't')).toBe('/torneios/t')
  })
})

describe('nextReminder', () => {
  const at = (iso: string) => new Date(iso).getTime()
  it('waits 12 hours', () => {
    const reminded = { remindedAt: '2026-12-23T10:00:00Z' } as GameVM
    expect(nextReminder(reminded, at('2026-12-23T21:59:00Z'))?.toISOString()).toBe('2026-12-23T22:00:00.000Z')
    expect(nextReminder(reminded, at('2026-12-23T22:00:00Z'))).toBeNull()
  })
  it('is free when it was never used, also in a copy saved before this existed', () => {
    expect(nextReminder({ remindedAt: null } as GameVM)).toBeNull()
    expect(nextReminder({} as GameVM)).toBeNull()
  })
})
