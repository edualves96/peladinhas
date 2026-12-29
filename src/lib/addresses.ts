// Every address of 5aside.site. addresses.test.ts checks them against the router and public/_headers.

/** Pages that aren't the app: plain HTML, written in site/, that anyone can read and Google can list. */
export const PUBLIC_PAGES = ['/futebol-5', '/organizar-torneio-futebol-5', '/sorteio-de-equipas', '/patrocinios', '/contacto', '/privacidade'] as const

/** How the app's own addresses start, besides Início. None is for Google: without a login they show the login, and an
    invite, a challenge or a tournament is only for whoever has the link. */
const APP_SECTIONS = ['ajudar', 'convite', 'desafio', 'desafios', 'equipa', 'gestor', 'jogo', 'notificacoes', 'pagamentos', 'perfil', 'plano', 'sondagem', 'sondagens', 'torneio', 'torneios']

export const isAppAddress = (path: string) => path === '/' || APP_SECTIONS.includes(path.split('/')[1] ?? '')
