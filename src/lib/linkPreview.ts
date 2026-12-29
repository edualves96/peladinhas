// What WhatsApp, and anything else that reads a link before showing it, says about an invite, a challenge or a
// tournament. Only what the page itself shows to whoever has the link.

export interface Preview {
  title: string
  text: string
}

/** Calls one of the functions of the database that are open to everyone. */
export type Ask = (name: 'tournament_page' | 'tournament_invite', code: string) => Promise<unknown>

interface Page {
  name: string
  venue: string
  starts_on: string
  state: string
  teams: unknown[]
}

interface Invite {
  tournament: string
  venue: string
  starts_on: string
  organiser: string
  team: string
  accepted: boolean
  state: string
}

const dayAndPlace = ({ starts_on, venue }: { starts_on: string; venue: string }) => {
  const day = new Date(`${starts_on}T12:00:00Z`).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  return `${day[0]!.toUpperCase()}${day.slice(1)}, ${venue}.`
}

const isCode = (code = '') => /^[0-9A-Z]{12}$/i.test(code)

/** Null for anything that keeps the site's own title. */
export async function previewOf(path: string, ask: Ask): Promise<Preview | null> {
  const [, section, first, second] = path.split('/')
  if (section === 'convite') return { title: 'Convite para uma equipa na 5aside', text: 'Abre o link para entrares: vês os jogos, respondes se vais e sabes quanto te cabe do campo.' }
  if (section === 'desafio') return { title: 'Desafio para um jogo na 5aside', text: 'Outra equipa quer jogar contra a tua. Abre o link para veres o dia, a hora e o campo, e responderes.' }
  if (section === 'ajudar') return { title: 'Convite para ajudar num torneio na 5aside', text: 'Abre o link para escreveres os resultados e quem marcou, no telemóvel. Entras com a tua conta, ou crias uma.' }
  if (section !== 'torneio') return null

  if (first === 'equipa') {
    const invite = isCode(second) ? ((await ask('tournament_invite', second!)) as Invite | null) : null
    if (!invite || !['draft', 'asked', 'live'].includes(invite.state)) return null
    return {
      title: `${invite.tournament}: convite para a equipa ${invite.team}`,
      text: `${dayAndPlace(invite)} Quem convida é ${invite.organiser}.${invite.accepted ? '' : ' Aceitas com um toque, sem criar conta.'}`,
    }
  }
  const page = isCode(first) ? ((await ask('tournament_page', first!)) as Page | null) : null
  if (!page) return null
  return {
    title: `${page.name} · Torneio na 5aside`,
    text: page.state === 'cancelled' ? 'Este torneio foi cancelado.' : `${dayAndPlace(page)} ${page.teams.length} equipas. Vê os jogos, os resultados e a classificação, sem precisares de conta.`,
  }
}

/** Names are typed by people, so nothing in them may count as HTML. */
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The app's page with another title and description. */
export function withPreview(html: string, { title, text }: Preview) {
  const [safeTitle, safeText] = [escape(title), escape(text)]
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${safeTitle}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, start: string) => start + safeTitle)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, start: string) => start + safeText)
}
