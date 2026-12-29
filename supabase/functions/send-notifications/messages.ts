// The words of every alert. Push, email and the bell inbox all say the same thing, so the app
// imports this file too (src/data/notifications.ts). No imports here: it runs in both places.

export type AlertType =
  | 'event_created'
  | 'event_changed'
  | 'event_cancelled'
  | 'event_restored'
  | 'reminder_first'
  | 'reminder_last'
  | 'reminder_manual'
  | 'players_missing'
  | 'push_on'
  | 'poll_created'
  | 'poll_reminder'
  | 'poll_reminder_manual'
  | 'expense_created'
  | 'expense_reminder'
  | 'expense_reminder_manual'
  | 'player_invited'
  | 'invite_accepted'
  | 'invite_left'
  | 'invite_full'
  | 'invite_removed'
  | 'sides_confirmed'
  | 'sides_outdated'
  | 'plan_trial_ending'
  | 'plan_ending'
  | 'plan_paused'
  | 'plan_requested'
  | 'plan_activated'
  | 'match_challenged'
  | 'match_accepted'
  | 'match_declined'
  | 'match_change_proposed'
  | 'match_change_declined'
  | 'match_left'
  | 'challenge_taken'
  | 'result_missing'
  | 'result_written'
  | 'result_disputed'
  | 'result_confirmed'
  | 'tournament_requested'
  | 'tournament_published'
  | 'tournament_matches'
  | 'tournament_moved'
  | 'tournament_result'
  | 'tournament_cancelled'
  | 'tournament_restored'

/** Written by private.event_payload() in the database, by private.notify_poll() for a poll, by private.notify_expense() for a payment, by private.challenge_payload() for a challenge, or by private.queue_plan_reminders(), private.request_plan() and private.activate_plan() for the plan. */
export interface AlertPayload {
  team?: string
  /** 'plan' is only for a payment: the cost of the plan, split like the pitch's. */
  kind?: 'game' | 'training' | 'plan'
  starts_at?: string
  deadline?: string
  venue?: string
  going?: number
  min?: number
  weekly?: boolean
  /** How it was before, in event_changed. */
  was_starts_at?: string
  was_venue?: string
  /** Polls only. */
  question?: string
  closes_at?: string
  /** Payments only. No amount when it goes to whoever paid for the pitch. */
  payer?: string
  total_cents?: number
  amount_cents?: number
  plays?: boolean
  guests?: number
  /** When it's the plan's cost. Zero when it was only for extra places. */
  months?: number
  /** Invites only: who invited, each one's part of the pitch, and the player's name when it goes to the team. */
  by?: string
  each_cents?: number
  player?: string
  /** Which invite, when it goes to the team. */
  invite?: string
  /** Sides only: the one this person plays on, and whether they were on the other before. */
  side?: 'bibs' | 'no_bibs'
  changed?: boolean
  /** For the captain: who isn't going any more, and who has no side yet. */
  gone?: string[]
  no_side?: string[]
  /** The plan only: which team, and its last day ("2027-02-16"). */
  team_id?: string
  last_day?: string
  /** Whether the team can pay online. When it can't, it asks for the plan in the app. Missing in alerts from before M9. */
  online?: boolean
  /** What was asked for or activated, besides the months: packs of 5 extra places, how much, or free for good. */
  packs?: number
  cents?: number
  free?: boolean
  /** Matches only: the other team, null while it isn't known, and whether they were the ones who cancelled. */
  opponent?: string | null
  by_opponent?: boolean
  /** A challenge's link, for the team that gets it. */
  code?: string
  /** What the other team wants to change it to, and which proposal that is. */
  new_starts_at?: string
  new_venue?: string
  proposal?: string
  /** A match's score as the other team wrote it, with whoever gets the alert first, and what their own team had written if it's something else. */
  us?: number
  them?: number
  was_us?: number
  was_them?: number
  /** Tournaments only: its name, which one, for how many teams, and whether it was already published and this is for more. The last day comes in last_day. */
  tournament?: string
  tournament_id?: string
  places?: number
  more?: boolean
  /** For its captains and helpers. The public page's code, only for captains: a helper writes the results on another screen. */
  page?: string
  helper?: boolean
  /** One match, by the names of its teams. */
  match_id?: string
  home?: string
  away?: string
  home_goals?: number | null
  away_goals?: number | null
  home_pens?: number | null
  away_pens?: number | null
  /** The team that didn't turn up, or that left the tournament when `left`. */
  no_show?: 'home' | 'away' | null
  left?: boolean
  /** Another result went out before this one. */
  corrected?: boolean
  pitch?: number
  was_pitch?: number
  /** It wasn't going to be played, because a team had left, and now it is. */
  back?: boolean
  /** The matches were made before, and now they're others. */
  again?: boolean
  /** What this person's team plays next, if that's known, and when the tournament goes on. */
  next?: { starts_at: string; pitch: number; opponent: string | null } | null
  next_at?: string | null
  /** A day of a tournament, in the team that plays: how many matches it has, and how many days this alert speaks for. With one match, `opponent` says against whom. */
  matches?: number
  games?: number
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const WEEKDAYS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados']
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const lisbon = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Lisbon',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
})

/** Always the day itself, never "amanhã": an alert may be read days later. */
function when(iso: string) {
  const part = Object.fromEntries(lisbon.formatToParts(new Date(iso)).map((p) => [p.type, Number(p.value)]))
  const weekday = new Date(Date.UTC(part.year!, part.month! - 1, part.day!)).getUTCDay()
  return {
    weekday,
    day: `${WEEKDAYS[weekday]} ${part.day} ${MONTHS[part.month! - 1]}`,
    time: `${String(part.hour).padStart(2, '0')}:${String(part.minute).padStart(2, '0')}`,
  }
}

/** "€5", "€4,17" */
const euros = (cents: number) => `€${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2).replace('.', ',')}`

/** "Carla", "Carla e Zé", "Carla, Eva e Zé" */
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : (names[0] ?? ''))

/** "3 meses, +5 lugares" */
const bought = ({ months = 0, packs = 0 }: AlertPayload) => [months > 0 && `${months} ${months === 1 ? 'mês' : 'meses'}`, packs > 0 && `+${packs * 5} lugares`].filter(Boolean).join(', ')

/** "16 fev": without the weekday, because "acabam ter" reads as something else. Noon is the same day in any time zone. */
const shortDay = (day: string) => when(`${day}T12:00:00Z`).day.split(' ').slice(1).join(' ')

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function alertText(type: AlertType, payload: AlertPayload): { title: string; body: string } {
  if (type === 'push_on') {
    return { title: 'Notificações ligadas', body: 'É aqui que te avisamos de jogos novos, mudanças, cancelamentos e prazos a acabar.' }
  }
  if (type === 'poll_created' || type === 'poll_reminder' || type === 'poll_reminder_manual') {
    const closes = when(payload.closes_at!)
    const news = type === 'poll_created'
    return {
      title: `${payload.team}: ${news ? 'nova sondagem' : type === 'poll_reminder' ? 'falta o teu voto' : 'estão à espera do teu voto'}`,
      body: `${payload.question} · ${news ? 'Vota até' : 'Fecha'} ${closes.day}, ${closes.time}.`,
    }
  }
  if (type === 'expense_created' || type === 'expense_reminder' || type === 'expense_reminder_manual') {
    const { team, payer, total_cents = 0, amount_cents, plays = true, guests = 0 } = payload
    const { months = 0 } = payload
    const pitch = payload.kind === 'plan' ? (months > 0 ? `plano de ${months} ${months === 1 ? 'mês' : 'meses'}` : 'plano: lugares extra') : `campo de ${when(payload.starts_at!).day}`
    if (amount_cents === undefined) return { title: `${team}: pagaste o ${pitch}`, body: `Ficou registado: ${euros(total_cents)}. Confirma na app quando te pagarem.` }
    // "a João", because "ao" or "à" would be a guess.
    const debt = `deves ${euros(amount_cents)} a ${payer}`
    const paid = 'toca em «Já paguei».'
    if (type !== 'expense_created') return { title: type === 'expense_reminder' ? `Ainda ${debt}` : `Lembrete: ${debt}`, body: `${team} · ${pitch}. Se já pagaste, ${paid}` }
    const brought = `${guests} ${guests === 1 ? 'convidado' : 'convidados'}`
    return { title: `${team}: ${debt}`, body: `${capital(pitch)}${guests === 0 ? '' : plays ? ` (tu + ${brought})` : ` (${brought})`}. Quando pagares, ${paid}` }
  }
  if (type === 'plan_trial_ending' || type === 'plan_ending' || type === 'plan_paused') {
    const { team, last_day = '', online = true } = payload
    const last = shortDay(last_day)
    if (type === 'plan_paused')
      return { title: `${team}: a equipa está em pausa`, body: `O plano acabou a ${last}. Continuam a ver tudo e nada foi apagado. ${online ? 'Paga' : 'Pede a ativação na app'} para voltarem a marcar jogos e a responder.` }
    const otherwise = 'Sem isso, ainda há 3 dias a funcionar e depois a equipa fica em pausa.'
    if (type === 'plan_trial_ending') return { title: `${team}: os dias grátis acabam a ${last}`, body: `Para continuar são €10 por mês, pela equipa toda.${online ? '' : ' Pede a ativação na app.'} ${otherwise}` }
    return { title: `${team}: o plano acaba a ${last}`, body: `Nada é cobrado sozinho. Para continuar, ${online ? 'paga mais meses' : 'pede mais meses na app'}. ${otherwise}` }
  }
  if (type === 'plan_requested') {
    return { title: `${payload.team}: pedem ${bought(payload)}`, body: `${payload.by} pediu o plano: ${euros(payload.cents ?? 0)}. Combina o pagamento por email e depois ativa-o no painel.` }
  }
  if (type === 'plan_activated') {
    const { team, months = 0, last_day = '', cents = 0, free = false } = payload
    if (free) return { title: `${team}: a equipa ficou grátis`, body: 'A partir de agora não paga a 5aside. Não tens de fazer mais nada.' }
    const split = cents > 0 ? ' Se quiseres, divide o valor pela equipa na app.' : ''
    if (months === 0) return { title: `${team}: ${bought(payload)} até ${shortDay(last_day)}`, body: `Já podes convidar mais gente.${split}` }
    return { title: `${team}: plano ativo até ${shortDay(last_day)}`, body: `Ficou ativado: ${bought(payload)}.${split}` }
  }
  if (type === 'tournament_requested') {
    const { tournament, by, places, cents = 0, more } = payload
    return { title: `Torneio ${tournament}: pedem até ${places} equipas`, body: `${by} quer ${more ? 'mais lugares' : 'publicar'}: ${euros(cents)}. Combina o pagamento por email e depois ${more ? 'dá-os' : 'publica-o'} no painel.` }
  }
  if (type === 'tournament_published') {
    const { tournament, places, more, last_day = '' } = payload
    if (more) return { title: `${tournament}: já cabem ${places} equipas`, body: 'Podes juntar mais equipas até haver o primeiro resultado.' }
    return { title: `${tournament}: o torneio está no ar`, body: `Manda o link da página a toda a gente. Dá para escrever resultados até ${shortDay(last_day)}.` }
  }
  if (type === 'tournament_matches' || type === 'tournament_moved' || type === 'tournament_result' || type === 'tournament_cancelled' || type === 'tournament_restored') return tournamentText(type, payload)
  const { team = '', venue = '', going = 0, min = 0, starts_at = '', deadline = starts_at, weekly = false } = payload
  const game = payload.kind === 'training' ? 'treino' : 'jogo'
  const start = when(starts_at)
  const place = `${start.day}, ${start.time} · ${venue}`
  const confirmed = `${going} ${going === 1 ? 'confirmado' : 'confirmados'}, mínimo ${min}.`
  const { opponent } = payload
  /** "Quintas FC", or "Quintas FC × Domingueiros" when it's a match. */
  const teams = opponent ? `${team} × ${opponent}` : team
  const against = opponent ? ` contra ${opponent}` : ''
  /** "Quintas FC 5–3 Domingueiros" */
  const score = `${team} ${payload.us}–${payload.them} ${opponent}`
  const until = deadline === starts_at ? 'Responde antes do início.' : `Responde até ${when(deadline).day}, ${when(deadline).time}.`
  if (payload.tournament) {
    const text = tournamentDayText(type, payload, place, until)
    if (text) return text
  }

  switch (type) {
    case 'event_created': {
      if (!weekly) return { title: `${team}: novo ${game}${against}`, body: `${capital(place)}. Vais?` }
      const every = start.weekday === 0 || start.weekday === 6 ? 'todos os' : 'todas as'
      return { title: `${team}: ${game} ${every} ${WEEKDAYS_PLURAL[start.weekday]}`, body: `Começa ${place}. Vais?` }
    }
    case 'event_changed': {
      const was = when(payload.was_starts_at ?? starts_at)
      const newPlace = (payload.was_venue ?? venue).toLowerCase() !== venue.toLowerCase()
      const newTime = was.day !== start.day || was.time !== start.time
      const what = [was.day !== start.day ? 'dia' : newTime && 'hora', newPlace && 'campo'].filter(Boolean).join(' e de ')
      const before = [was.day !== start.day ? `${was.day}, ${was.time}` : newTime && was.time, newPlace && payload.was_venue].filter(Boolean).join(' · ')
      return {
        title: `${team}: ${weekly ? `os ${game}s mudaram` : `${game}${against} mudou`} de ${what}`,
        // Answers already given still count, so whoever can't make the new time has to say so.
        body: `${weekly ? 'A partir de' : 'Agora:'} ${place}. Antes: ${before}.${newTime ? ' Confirma se vais.' : ''}`,
      }
    }
    case 'event_cancelled':
      return { title: `${team}: ${game}${against} cancelado`, body: `Era ${place}.${payload.by_opponent ? ` Quem cancelou foi a outra equipa.` : ''}` }
    case 'event_restored':
      return { title: `${team}: afinal há ${game}${against}`, body: `Volta a estar marcado: ${place}.` }
    case 'reminder_first':
      return { title: `Vais ao ${game} de ${start.day}?`, body: `${teams} · ${start.time}. ${until}` }
    case 'reminder_last':
      return { title: `Última chamada: vais ao ${game} de ${start.day}?`, body: `${teams} · ${start.time}. ${until}` }
    case 'reminder_manual':
      return { title: `Vais ao ${game} de ${start.day}?`, body: `${teams} · ${start.time}. Estão à espera da tua resposta.` }
    case 'players_missing': {
      const missing = Math.max(1, min - going)
      return {
        title: `${missing === 1 ? 'Falta' : 'Faltam'} ${missing} para o ${game} de ${start.day}`,
        body: `${teams} · ${start.time}. ${confirmed}`,
      }
    }
    case 'player_invited':
      return {
        title: `${team}: falta gente para um ${game}. Vais?`,
        body: `${capital(place)}${payload.each_cents ? ` · ${euros(payload.each_cents)}` : ''}.${payload.by ? ` Convite de ${payload.by}.` : ''}`,
      }
    case 'invite_accepted':
      return { title: `${payload.player} vai ao ${game} de ${start.day}`, body: `${team} · ${start.time}. Aceitou o convite. ${confirmed}` }
    case 'invite_left':
      return { title: `${payload.player} já não vai ao ${game} de ${start.day}`, body: `${team} · ${start.time}. ${confirmed}` }
    case 'invite_full':
      return { title: `${team}: o ${game} já está completo`, body: `${capital(start.day)}, ${start.time}. Já não precisas de responder. Fica para a próxima.` }
    case 'invite_removed':
      return { title: `${team}: já não estás na lista do ${game}`, body: `Era ${start.day}, ${start.time}. A equipa tirou-te da lista.` }
    case 'sides_confirmed': {
      const plays = payload.side === 'bibs' ? 'com colete' : 'sem colete'
      return {
        title: payload.changed ? `Mudaste de equipa: agora jogas ${plays}` : `Equipas feitas: jogas ${plays}`,
        body: `${team} · ${game} de ${start.day}, ${start.time}.`,
      }
    }
    case 'sides_outdated': {
      const { gone = [], no_side = [] } = payload
      const what = [gone.length > 0 && `Já não ${gone.length === 1 ? 'vai' : 'vão'}: ${list(gone)}.`, no_side.length > 0 && `Sem equipa: ${list(no_side)}.`].filter(Boolean).join(' ')
      return { title: `As equipas do ${game} de ${start.day} precisam de um acerto`, body: `${team} · ${start.time}. ${what}` }
    }
    // Without verbs for the other team: its name may be "Domingueiros" or "Quintas FC".
    case 'match_challenged':
      return { title: `Desafio: ${opponent} × ${team}`, body: `${capital(place)}. Aceitas?` }
    case 'match_accepted':
      return { title: `Desafio aceite: ${teams}`, body: `${capital(place)}. O jogo já está nas duas equipas.` }
    case 'match_declined':
      // Several teams were asked, and none of them can.
      if (!opponent) return { title: `${team}: ainda sem adversário para ${start.day}`, body: `As equipas que desafiaste para as ${start.time} não podem. Procura outras, ou manda o link a quem conheces.` }
      return { title: `Desafio recusado: ${teams}`, body: `${capital(place)}. Podes mandar o link a outra equipa.` }
    case 'match_change_proposed':
    case 'match_change_declined': {
      const next = when(payload.new_starts_at ?? starts_at)
      const wanted = `${next.day}, ${next.time} · ${payload.new_venue ?? venue}`
      return type === 'match_change_proposed'
        ? { title: `Pedido para mudar: ${teams}`, body: `Passava para ${wanted}. Está marcado para ${place}. Aceitas?` }
        : { title: `Mudança recusada: ${teams}`, body: `Continua marcado para ${place}. O pedido era ${wanted}.` }
    }
    case 'match_left':
      return { title: `${teams}: a outra equipa fechou`, body: `Já não está na 5aside, mas o jogo de ${start.day}, ${start.time} continua marcado. Confirma com eles se ainda se joga.` }
    case 'challenge_taken':
      return { title: `Desafio fechado: ${opponent} × ${team}`, body: `Outra equipa aceitou primeiro o jogo de ${start.day}, ${start.time}. Fica para a próxima.` }
    case 'result_missing':
      return { title: `Como ficou? ${teams}`, body: 'Fecha o jogo: escreve o resultado, quem jogou e quem marcou.' }
    case 'result_written':
      return { title: `Resultado por confirmar: ${score}`, body: `A outra equipa fechou o jogo de ${start.day}. Confirma o resultado e vê se quem marcou está certo. Sem resposta em 48 horas, fica a contar.` }
    case 'result_disputed':
      return { title: `Resultado por acertar: ${teams}`, body: `Para a outra equipa ficou ${payload.us}–${payload.them}. A tua escreveu ${payload.was_us}–${payload.was_them}. Fica por confirmar até dizerem o mesmo.` }
    case 'result_confirmed':
      return { title: `Resultado confirmado: ${score}`, body: `Jogo de ${start.day}. Já conta para as duas equipas.` }
  }
}

/** "2 jogos", or nothing when it isn't known: the day may have no matches any more. */
const matchCount = (matches = 0) => (matches > 0 ? `${matches} ${matches === 1 ? 'jogo' : 'jogos'}` : '')

/** For a team that plays in a tournament: a day of it is one game in the app, with one or more matches. Null when the words for any other game will do. */
function tournamentDayText(type: AlertType, payload: AlertPayload, place: string, until: string): { title: string; body: string } | null {
  const { team, tournament, venue = '', starts_at = '', opponent, matches = 1, games = 1 } = payload
  const start = when(starts_at)
  const against = opponent ? ` contra ${opponent}` : ''
  const several = games > 1 || matches > 1
  const first = `${games} dias de jogos. O primeiro`
  switch (type) {
    case 'event_created':
      if (games > 1) return { title: `${team}: ${tournament}`, body: `${first}: ${place}. Vais?` }
      return { title: `${team}: ${tournament}${against && `,${against}`}`, body: `${[capital(place), several && matchCount(matches)].filter(Boolean).join(' · ')}. Vais?` }
    case 'event_changed': {
      const was = when(payload.was_starts_at ?? starts_at)
      const newPlace = (payload.was_venue ?? venue).toLowerCase() !== venue.toLowerCase()
      const newDay = was.day !== start.day
      const newTime = newDay || was.time !== start.time
      const what = [newDay ? 'dia' : newTime && 'hora', newPlace && 'campo'].filter(Boolean).join(' e de ')
      const before = [newDay ? `${was.day}, ${was.time}` : newTime && was.time, newPlace && payload.was_venue].filter(Boolean).join(' · ')
      return {
        title: `${team}: ${payload.weekly || several ? 'os jogos mudaram' : `o jogo${against} mudou`} de ${what}`,
        body: `${tournament}. ${payload.weekly ? 'A partir de' : 'Agora:'} ${place}. Antes: ${before}.${newTime ? ' Confirma se vais.' : ''}`,
      }
    }
    case 'event_cancelled':
      if (games > 1) return { title: `${team}: jogos cancelados`, body: `${tournament}. Eram ${first} era ${place}.` }
      return { title: `${team}: jogo${against} cancelado`, body: `${tournament}. Era ${place}.` }
    case 'event_restored':
      if (games > 1) return { title: `${team}: afinal há jogos`, body: `${tournament}. ${first}: ${place}.` }
      return { title: `${team}: afinal há jogo${against}`, body: `${tournament}. Volta a estar marcado: ${place}.` }
    case 'reminder_first':
    case 'reminder_last':
    case 'reminder_manual': {
      const day = `${several ? 'aos jogos' : 'ao jogo'} de ${start.day}?`
      const who = `${opponent ? `${team} × ${opponent}` : team} · ${tournament} · ${start.time}`
      if (type === 'reminder_manual') return { title: `Vais ${day}`, body: `${who}. Estão à espera da tua resposta.` }
      return { title: type === 'reminder_last' ? `Última chamada: vais ${day}` : `Vais ${day}`, body: `${who}. ${until}` }
    }
    case 'player_invited':
      return {
        title: `${team}: falta gente para um torneio. Vais?`,
        body: `${tournament}. ${[capital(place), matchCount(matches), payload.each_cents && euros(payload.each_cents)].filter(Boolean).join(' · ')}.${payload.by ? ` Convite de ${payload.by}.` : ''}`,
      }
    default:
      return null
  }
}

/** "sáb 7 fev, 10:00 · Campo 2" */
const kickOff = (iso: string, pitch?: number) => `${when(iso).day}, ${when(iso).time}${pitch ? ` · Campo ${pitch}` : ''}`

/** For a tournament's captains and helpers. Never who scored: the organiser may keep the names hidden. */
function tournamentText(type: 'tournament_matches' | 'tournament_moved' | 'tournament_result' | 'tournament_cancelled' | 'tournament_restored', payload: AlertPayload): { title: string; body: string } {
  const { tournament, home = '', away = '', starts_at = '', pitch, next, next_at, helper = false } = payload
  const teams = `${home} × ${away}`
  const nextMatch = next && `${kickOff(next.starts_at, next.pitch)}${next.opponent ? `, contra ${next.opponent}` : ''}.`
  switch (type) {
    case 'tournament_matches': {
      const title = `${tournament}: ${payload.again ? 'os jogos foram marcados outra vez' : 'os jogos já estão marcados'}`
      if (helper) return { title, body: 'Vê quando são. É aí que escreves os resultados e quem marcou.' }
      return { title, body: nextMatch ? `Primeiro jogo da tua equipa: ${nextMatch}` : 'Abre a página para veres quando joga a tua equipa.' }
    }
    case 'tournament_moved': {
      const now = `${capital(kickOff(starts_at, pitch))}.`
      if (payload.back) return { title: `${tournament}: afinal há ${teams}`, body: `A equipa que tinha desistido continua. ${now}` }
      const [start, was] = [when(starts_at), when(payload.was_starts_at ?? starts_at)]
      const newDay = was.day !== start.day
      const newTime = newDay || was.time !== start.time
      const newPitch = payload.was_pitch !== pitch
      const what = [newDay ? 'dia' : newTime && 'hora', newPitch && 'campo'].filter(Boolean).join(' e de ')
      const before = [newDay ? `${was.day}, ${was.time}` : newTime && was.time, newPitch && `Campo ${payload.was_pitch}`].filter(Boolean).join(' · ')
      return { title: `${teams}: o jogo mudou de ${what}`, body: `${tournament}. Agora: ${kickOff(starts_at, pitch)}. Antes: ${before}.` }
    }
    case 'tournament_result': {
      const { home_goals, away_goals, home_pens, away_pens, no_show, left, corrected } = payload
      const pens = home_pens === null || home_pens === undefined ? '' : ` (${home_pens}–${away_pens} nos penáltis)`
      const absent = no_show && `A equipa ${no_show === 'home' ? home : away} ${left ? 'desistiu do torneio' : 'faltou'}.`
      return {
        title: `${corrected ? 'Resultado corrigido: ' : ''}${home} ${home_goals}–${away_goals} ${away}${pens}`,
        body: [`${tournament}.`, absent, nextMatch ? `Próximo jogo da tua equipa: ${nextMatch}` : 'Vê a página do torneio.'].filter(Boolean).join(' '),
      }
    }
    case 'tournament_cancelled':
      return { title: `${tournament}: o torneio foi cancelado`, body: next_at ? `O próximo jogo era ${kickOff(next_at)}. Já não se joga.` : 'Os jogos que faltavam já não se jogam.' }
    case 'tournament_restored':
      return { title: `${tournament}: afinal há torneio`, body: `${next_at ? `Continua ${kickOff(next_at)}. ` : ''}${helper ? 'Voltas a poder escrever os resultados.' : 'Vê na página quando joga a tua equipa.'}` }
  }
}

/** Where a tap leads, inside the app. */
export const alertPath = (type: AlertType, eventId: string | null, pollId?: string | null, expenseId?: string | null, planTeamId?: string, challenge?: string, tournament?: string, page?: string) =>
  eventId
    ? `/jogo/${eventId}`
    : pollId
      ? `/sondagem/${pollId}`
      : expenseId
        ? `/pagamentos/${expenseId}`
        : planTeamId
          ? // A Gestor isn't in the team, so theirs opens in the dashboard.
            type === 'plan_requested' ? `/gestor/equipas/${planTeamId}` : `/plano/${planTeamId}`
          : challenge
            ? `/desafio/${challenge}`
            : tournament
              ? type === 'tournament_requested' ? `/gestor/torneios/${tournament}` : page ? `/torneio/${page}` : `/torneios/${tournament}`
              : '/notificacoes'
