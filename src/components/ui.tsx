import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react'

/** The look of every button, and of a link that is one. Two heights: 48 px, and 44 px for the small ones. */
const button = 'inline-flex items-center justify-center gap-2 rounded-xl text-center leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-50'
const big = `${button} min-h-12 w-full px-4 py-2 text-base`
const small = `${button} min-h-11 px-3.5 py-2 text-sm`
const lime = 'bg-accent font-bold text-bg hover:bg-accent-hover'
const outlined = 'border border-edge font-semibold hover:bg-surface-2'

/** Solid lime is for what to do next: one on a screen, at most. */
export const primaryClass = `${big} ${lime}`
export const secondaryClass = `${big} ${outlined} text-ink`
export const smallPrimaryClass = `${small} ${lime}`
export const smallClass = `${small} ${outlined} text-ink`
/** For what deletes or undoes. */
export const dangerClass = `${big} ${outlined} text-danger`

const text = 'inline-flex min-h-11 items-center gap-1 text-left text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50'
/** A link, or a button that looks like one. As tall as the others, although the words are small. */
export const textLinkClass = `${text} text-accent hover:text-accent-hover`
/** The same for what's seldom needed. */
export const quietLinkClass = `${text} text-soft underline-offset-4 hover:text-ink hover:underline`

/** − and +, big enough for a thumb. */
export const stepClass = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-soft hover:bg-surface-2 hover:text-ink disabled:opacity-40'

/** One of a few, and the one that's chosen: a lime edge and lime words, everywhere. */
export const optionClass = (chosen: boolean) => `border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${chosen ? 'border-accent text-accent' : 'border-edge text-ink hover:bg-surface-2'}`

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

export function PrimaryButton({ className = '', ...props }: ButtonProps) {
  return <button className={`${primaryClass} ${className}`} {...props} />
}

export function SecondaryButton({ className = '', ...props }: ButtonProps) {
  return <button className={`${secondaryClass} ${className}`} {...props} />
}

export function DangerButton({ className = '', ...props }: ButtonProps) {
  return <button className={`${dangerClass} ${className}`} {...props} />
}

/** For inputs, and for the selects and boxes of text that look like one. Red while it's marked as wrong. */
export const inputClass = 'min-h-12 w-full rounded-xl border border-edge bg-bg px-4 text-base text-ink outline-none placeholder:text-muted focus:border-accent aria-invalid:border-danger'

export function TextInput({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`${inputClass} ${className}`} {...props} />
}

export function Switch({ on, onChange, disabled, labelledBy }: { on: boolean; onChange: (on: boolean) => void; disabled?: boolean; labelledBy: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      // The switch is 32 px tall, and what answers to a finger is 44.
      className={`relative h-8 w-[52px] shrink-0 rounded-full after:absolute after:-inset-1.5 disabled:opacity-50 ${on ? 'bg-accent' : 'bg-edge'}`}
    >
      <span className={`absolute top-1 h-6 w-6 rounded-full bg-bg transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  )
}

export function ErrorText({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p role="alert" id={id} className="m-0 text-sm text-danger">
      {children}
    </p>
  )
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className="text-accent" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 7.5l4 2.9-1.5 4.6h-5L8 10.4z" fill="currentColor" />
        <path d="M12 7.5V2.5M16 10.4l5-1.4M14.5 15l2.6 4.3M9.5 15l-2.6 4.3M8 10.4L3 9" />
      </svg>
      <span className="font-display text-xl font-bold leading-none tracking-wide">
        <span className="text-accent">5</span>aside
      </span>
    </div>
  )
}

export function Splash() {
  return (
    <div className="flex flex-1 items-center justify-center" aria-busy="true">
      <Logo size={36} />
    </div>
  )
}
