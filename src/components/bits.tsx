import { Link, Navigate, useRouterState } from '@tanstack/react-router'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { InstallButton } from './InstallButton'
import { IconBack, IconBell, IconChart, IconChevron, IconCup, IconEuro, IconHome, IconTeam, IconUser, IconWallet } from './icons'
import { Logo, primaryClass, SecondaryButton } from './ui'
import { RefusedError } from '@/data/teams'
import { CoachButton } from '@/features/coach/CoachButton'
import { UnreadBadge } from '@/features/notifications/UnreadBadge'
import { IS_DEMO } from '@/lib/demoMode'
import { useCoachStatus, useManagerRole } from '@/data/queries'
import { usePollsFrom } from '@/lib/pollsFrom'

/** The heading above a list or a block, under the screen's own title. */
export function SectionTitle({ children, id, className = '' }: { children: ReactNode; id?: string; className?: string }) {
  return (
    <h2 id={id} className={`m-0 min-w-0 break-words text-base font-semibold ${className}`}>
      {children}
    </h2>
  )
}

/** A heading, what can be done there, and the list or block it's about. */
export function Section({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={`flex flex-col gap-2 ${className}`}>
      <div className="-mb-1 flex min-h-11 items-center justify-between gap-3">
        <SectionTitle id={id}>{title}</SectionTitle>
        {action}
      </div>
      {children}
    </section>
  )
}

/** A list: one box, and a line between its rows. */
export function List({ children, className = '', as: As = 'div', ...rest }: { children: ReactNode; className?: string; as?: 'div' | 'ul' | 'ol'; 'aria-label'?: string }) {
  return (
    <As className={`m-0 flex list-none flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface p-0 ${className}`} {...rest}>
      {children}
    </As>
  )
}

/** A row of a list that opens something, or does it. */
export const rowClass = 'flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-surface-2 focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
/** A row that's only there to be read. */
export const plainRowClass = 'flex min-h-14 w-full items-center gap-3 px-3.5 py-2'

/** What a row says: the name, and under it what matters now. */
export function RowText({ title, children, className = '' }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={`block break-words text-base font-semibold leading-snug ${className}`}>{title}</span>
      {children && <span className="mt-0.5 block break-words text-sm text-muted">{children}</span>}
    </span>
  )
}

export const RowArrow = () => <IconChevron className="shrink-0 text-muted" />

/** The day of a row, on its left. */
export function RowDay({ top, day }: { top: string; day: number | string }) {
  return (
    <span className="w-8 shrink-0 text-center">
      <span className="block text-xs text-muted">{top}</span>
      <span className="block font-display text-lg font-bold leading-none">{day}</span>
    </span>
  )
}

/** What a row still asks of who's reading it. */
export const Todo = ({ children }: { children: ReactNode }) => <span className="font-semibold text-warn">{children}</span>

export function Avatar({ initials, size = 32, highlight = false }: { initials: string; size?: number; highlight?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-line font-bold text-soft ${highlight ? 'border-2 border-accent' : ''}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}

/** A row of small bars: filled ones in lime. */
export function SlotsBar({ filled, total, className = '' }: { filled: number; total: number; className?: string }) {
  return (
    <div className={`grid gap-1 ${className}`} style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <div key={i} className={`h-1.5 rounded-full ${i < filled ? 'bg-accent' : 'bg-line'}`} />
      ))}
    </div>
  )
}

export type RsvpChoice = 'going' | 'maybe' | 'not_going'

const RSVP_STYLES: Record<RsvpChoice, string> = {
  going: 'border-accent bg-accent text-bg',
  maybe: 'border-warn bg-warn text-bg',
  not_going: 'border-danger bg-danger text-bg',
}

/** Vou / Talvez / Não vou. Tapping the chosen one again clears the answer. */
export function RsvpButtons({ value, onChange, disabled }: { value: RsvpChoice | null; onChange: (next: RsvpChoice | null) => void; disabled?: boolean }) {
  const { t } = useTranslation()
  const choices: RsvpChoice[] = ['going', 'maybe', 'not_going']
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('rsvp.label')}>
      {choices.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={value === c}
          disabled={disabled}
          onClick={() => onChange(value === c ? null : c)}
          className={`h-12 rounded-xl border text-base font-bold transition-colors disabled:opacity-50 ${
            value === c ? RSVP_STYLES[c] : 'border-edge text-ink hover:bg-surface-2'
          }`}
        >
          {t(`rsvp.${c}`)}
        </button>
      ))}
    </div>
  )
}

/** The one big title of a screen. */
export const titleClass = 'm-0 break-words font-display text-xl font-bold'

type Title = { title: string; where?: undefined } | { title?: undefined; where: string }

/** Back arrow, for screens below the main tabs, and the screen's title. Where the title is further down, in the content, only `where` we are. */
export function PageHeader({ title, where, back, right }: Title & { back: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-center gap-1 px-1.5 py-2">
      {back}
      {title === undefined ? <p className="m-0 min-w-0 flex-1 truncate text-base font-semibold">{where}</p> : <h1 className={`${titleClass} min-w-0 flex-1 py-1`}>{title}</h1>}
      {right}
    </header>
  )
}

export const backLinkClass = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface'

export function BackIcon() {
  return <IconBack />
}

function useCurrentPath() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '')
  return path.startsWith(base) ? path.slice(base.length) || '/' : path
}

function useTabs() {
  const { t } = useTranslation()
  const current = useCurrentPath()
  const onPoll = current.startsWith('/sondage')
  const fromTeam = usePollsFrom() === 'team'
  return [
    { to: '/', label: t('nav.home'), icon: <IconHome />, on: current === '/' || current.startsWith('/jogo') || (onPoll && !fromTeam) },
    { to: '/equipa', label: t('nav.team'), icon: <IconTeam />, on: current.startsWith('/equipa') || (onPoll && fromTeam) },
    ...(IS_DEMO ? [] : [{ to: '/torneios', label: t('tournament.title'), icon: <IconCup />, on: current.startsWith('/torneios') } as const]),
    { to: '/pagamentos', label: t('nav.money'), icon: <IconWallet />, on: current.startsWith('/pagamentos') || current.startsWith('/plano/') },
    ...(IS_DEMO ? [] : [{ to: '/plano', label: t('nav.prices'), icon: <IconEuro size={22} />, on: current === '/plano' } as const]),
    { to: '/perfil', label: t('nav.profile'), icon: <IconUser />, on: current.startsWith('/perfil') },
  ] as const
}

/** The main tabs, at the bottom on phones, each as wide as its word needs: six equal ones don't fit the narrowest. Computers get the side menu instead. */
export function BottomNav() {
  const { t } = useTranslation()
  const tabs = useTabs()
  return (
    <nav aria-label={t('nav.label')} className="grid auto-cols-auto grid-flow-col border-t border-line bg-bar px-1 pb-3 pt-1.5 lg:hidden">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          // Only tab.on says which one is chosen: /plano/<team> is in Pagamentos, not in Preços.
          activeOptions={{ exact: true }}
          aria-current={tab.on ? 'page' : undefined}
          className={`flex flex-col items-center gap-[3px] py-1.5 text-xs font-semibold ${tab.on ? 'text-accent' : 'text-muted hover:text-soft'}`}
        >
          {tab.icon}
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

/** Computers and tablets in landscape: logo, the main sections and "Instalar app" down the left. */
const sideLink = (on: boolean) => `flex h-11 items-center gap-3 rounded-xl border px-3 text-base font-semibold ${on ? 'border-accent text-accent' : 'border-transparent text-soft hover:bg-surface hover:text-ink'}`

function SideNav() {
  const { t } = useTranslation()
  const tabs = useTabs()
  const current = useCurrentPath()
  const onAlerts = current.startsWith('/notificacoes')
  const onGestor = current.startsWith('/gestor')
  const role = useManagerRole().data
  return (
    <aside className={`sticky top-0 hidden w-60 shrink-0 flex-col gap-6 self-start border-r border-line py-6 pr-5 lg:flex ${IS_DEMO ? 'lg:min-h-[calc(100dvh-4rem)]' : 'lg:min-h-dvh'}`}>
      <Link to="/" aria-label={t('nav.home')} className="px-3">
        <Logo />
      </Link>
      <nav aria-label={t('nav.label')} className="flex flex-col gap-1">
        {tabs.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            activeOptions={{ exact: true }}
            aria-current={tab.on ? 'page' : undefined}
            className={sideLink(tab.on)}
          >
            {tab.icon}
            {tab.label}
          </Link>
        ))}
        {!IS_DEMO && (
          <Link to="/notificacoes" aria-current={onAlerts ? 'page' : undefined} className={sideLink(onAlerts)}>
            <IconBell size={22} />
            <span className="flex-1">{t('nav.alerts')}</span>
            <UnreadBadge />
          </Link>
        )}
        {!IS_DEMO && role && (
          <Link to="/gestor" aria-current={onGestor ? 'page' : undefined} className={sideLink(onGestor)}>
            <IconChart size={22} />
            {t('gestor.title')}
          </Link>
        )}
      </nav>
      <div className="border-t border-line px-1 pt-5">
        <InstallButton />
      </div>
    </aside>
  )
}

/** Wraps every signed-in screen: side menu on wide screens, nothing extra on phones. */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full flex-1 lg:max-w-6xl lg:gap-8 lg:px-6">
      <SideNav />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

/** The Coach's button, just above whatever stays at the bottom of the screen. On computers, in the corner of the window. */
function Bottom({ coach = true, raised, children }: { coach?: boolean; raised?: boolean; children?: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10">
      {!IS_DEMO && coach && <CoachButton raised={raised} />}
      {children}
    </div>
  )
}

/** With room under the last thing on the screen, so that the button never covers it. */
const useRoom = (coach = true) => (useCoachStatus().data?.on && coach ? 'pb-20' : null)

/** A main-tab screen: scrolling content with the bottom tabs (side menu on computers). */
export function TabScreen({ header, children }: { header?: ReactNode; children: ReactNode }) {
  const room = useRoom()
  return (
    <AppFrame>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:max-w-4xl lg:pt-4">
        {header}
        <main className={`flex flex-1 flex-col gap-4 px-4 pt-1 ${room ?? 'pb-4'}`}>{children}</main>
        <Bottom>
          <BottomNav />
        </Bottom>
      </div>
    </AppFrame>
  )
}

/** A screen below the tabs: back header, content, and an optional action bar at the bottom. Without The Coach where there's a map. */
export function DetailScreen({ header, children, footer, coach }: { header: ReactNode; children: ReactNode; footer?: ReactNode; coach?: boolean }) {
  const room = useRoom(coach)
  return (
    <AppFrame>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:max-w-2xl lg:pt-4">
        {header}
        <main className={`flex flex-1 flex-col gap-4 px-4 pt-1 ${room ?? 'pb-5'}`}>{children}</main>
        <Bottom coach={coach} raised={!!footer}>
          {footer && <div className="border-t border-line bg-bar px-4 pb-4 pt-3 lg:rounded-t-xl lg:border-x">{footer}</div>}
        </Bottom>
      </div>
    </AppFrame>
  )
}

/** The app's one box, for what isn't a list. */
export function Panel({ children, className = '', as: As = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div'; 'aria-labelledby'?: string }) {
  return (
    <As className={`flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 ${className}`} {...rest}>
      {children}
    </As>
  )
}

export function Notice({ tone = 'ok', children }: { tone?: 'ok' | 'warn'; children: ReactNode }) {
  const cls = tone === 'ok' ? 'border-ok-line bg-ok-bg text-ok-ink' : 'border-warn-line bg-warn-bg text-warn-ink'
  return (
    <div role="status" className={`rounded-xl border px-3 py-2.5 text-sm leading-snug ${cls}`}>
      {children}
    </div>
  )
}

interface QueryState {
  isError: boolean
  error: unknown
  refetch: () => unknown
}

const bone = 'animate-pulse rounded-xl bg-surface motion-reduce:animate-none'

/** The shape of a screen while its data comes: a title, the block that matters most, and a list. */
function Bones({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div className={`${bone} h-8 w-2/3`} />
      <div className={`${bone} h-44`} />
      <div className={`${bone} mt-2 h-5 w-1/3`} />
      <div className={`${bone} h-40`} />
    </div>
  )
}

/** What a screen can be about that may be gone by the time someone opens its link. */
export type Gone = 'game' | 'poll' | 'payment' | 'tournament' | 'page'

/** In place of a screen whose game, poll, payment or tournament isn't there, or isn't for who's asking. */
export function GoneScreen({ what }: { what: Gone }) {
  const { t } = useTranslation()
  return (
    <DetailScreen header={null}>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
        <h1 className={`${titleClass} text-balance`}>{t(`gone.${what}`)}</h1>
        <p className="m-0 max-w-xs text-sm text-muted">{t(what === 'page' ? 'gone.pageText' : 'gone.text')}</p>
        <Link to="/" className={`${primaryClass} !w-auto !px-6`}>
          {t('gone.home')}
        </Link>
      </div>
    </DetailScreen>
  )
}

/** The same inside a screen that's already there: what's still to come, or why it didn't. */
export function Loading({ query }: { query?: QueryState }) {
  const { t } = useTranslation()
  if (!query?.isError) return <Bones label={t('app.loading')} />
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
      <p className="m-0 max-w-xs text-soft">{t('app.loadError')}</p>
      <SecondaryButton type="button" onClick={() => void query.refetch()} className="!w-auto !px-6">
        {t('profile.retry')}
      </SecondaryButton>
    </div>
  )
}

/**
 * While a screen's data loads: its shape, in a `tab` or below one. When the answer is no, says that what it's about is `gone`,
 * or goes to Início when that says nothing (no longer in the team). When the data couldn't be fetched, says so and offers to
 * try again.
 */
export function LoadingScreen({ query, gone, tab = false }: { query?: QueryState; gone?: Gone; tab?: boolean }) {
  if (query?.isError && query.error instanceof RefusedError) return gone ? <GoneScreen what={gone} /> : <Navigate to="/" replace />
  const content = <Loading query={query} />
  return tab ? <TabScreen header={<div className="h-14" />}>{content}</TabScreen> : <DetailScreen header={<div className="h-14" />}>{content}</DetailScreen>
}
