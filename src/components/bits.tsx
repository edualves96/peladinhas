import { Link, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IconBack, IconHome, IconTeam, IconUser, IconWallet } from './icons'

/** Small uppercase heading above a block, as in the mockup. */
export function SectionLabel({ children, id, className = '' }: { children: ReactNode; id?: string; className?: string }) {
  return (
    <h2 id={id} className={`m-0 text-xs font-semibold uppercase tracking-[0.08em] text-muted ${className}`}>
      {children}
    </h2>
  )
}

export function Avatar({ initials, size = 32, highlight = false }: { initials: string; size?: number; highlight?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#2a3340] font-bold text-soft ${highlight ? 'border-2 border-accent' : ''}`}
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
          className={`h-[46px] rounded-[10px] border text-[15px] font-bold transition-colors disabled:opacity-50 ${
            value === c ? RSVP_STYLES[c] : 'border-line bg-surface-2 text-ink hover:border-muted'
          }`}
        >
          {t(`rsvp.${c}`)}
        </button>
      ))}
    </div>
  )
}

/** Back arrow and a title, for screens below the main tabs. */
export function PageHeader({ title, back, right }: { title: string; back: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-center gap-1 px-1.5 py-2">
      {back}
      <h1 className="m-0 min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
      {right}
    </header>
  )
}

export const backLinkClass = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface'

export function BackIcon() {
  return <IconBack />
}

/** The four main tabs. */
export function BottomNav() {
  const { t } = useTranslation()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const tabs = [
    { to: '/', label: t('nav.home'), icon: <IconHome />, active: (p: string) => p === '/' || p.startsWith('/jogo') || p.startsWith('/sondage') },
    { to: '/equipa', label: t('nav.team'), icon: <IconTeam />, active: (p: string) => p.startsWith('/equipa') },
    { to: '/pagamentos', label: t('nav.money'), icon: <IconWallet />, active: (p: string) => p.startsWith('/pagamentos') },
    { to: '/perfil', label: t('nav.profile'), icon: <IconUser />, active: (p: string) => p.startsWith('/perfil') },
  ] as const
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '')
  const current = path.startsWith(base) ? path.slice(base.length) || '/' : path
  return (
    <nav aria-label={t('nav.label')} className="sticky bottom-0 z-10 grid grid-cols-4 border-t border-line bg-[#10141a] px-1 pb-3 pt-1.5">
      {tabs.map((tab) => {
        const on = tab.active(current)
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={on ? 'page' : undefined}
            className={`flex flex-col items-center gap-[3px] py-1.5 text-[11px] font-semibold ${on ? 'text-accent' : 'text-muted hover:text-soft'}`}
          >
            {tab.icon}
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** A main-tab screen: scrolling content with the bottom tabs. */
export function TabScreen({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      {header}
      <main className="flex flex-1 flex-col gap-3 px-4 pb-4 pt-1">{children}</main>
      <BottomNav />
    </div>
  )
}

/** A screen below the tabs: back header, content, and an optional action bar at the bottom. */
export function DetailScreen({ header, children, footer }: { header: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      {header}
      <main className="flex flex-1 flex-col gap-3.5 px-4 pb-5 pt-1">{children}</main>
      {footer && <div className="sticky bottom-0 z-10 border-t border-line bg-[#10141a] px-4 pb-4 pt-3">{footer}</div>}
    </div>
  )
}

export function Panel({ children, className = '', as: As = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div'; 'aria-labelledby'?: string }) {
  return (
    <As className={`flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-3.5 ${className}`} {...rest}>
      {children}
    </As>
  )
}

export function Notice({ tone = 'ok', children }: { tone?: 'ok' | 'warn'; children: ReactNode }) {
  const cls = tone === 'ok' ? 'border-[#3b4a1c] bg-[#18200f] text-[#ddf59a]' : 'border-warn-line bg-warn-bg text-warn-ink'
  return (
    <div role="status" className={`rounded-[10px] border px-3 py-2.5 text-[13px] leading-snug ${cls}`}>
      {children}
    </div>
  )
}

export function LoadingScreen() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-1 items-center justify-center p-10 text-sm text-muted" role="status">
      {t('app.loading')}
    </div>
  )
}
