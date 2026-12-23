import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

const buttonBase =
  'inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50'

export function PrimaryButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`${buttonBase} bg-accent text-bg hover:bg-accent-hover ${className}`} {...props} />
}

export function SecondaryButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`${buttonBase} border border-line bg-surface font-semibold text-ink hover:bg-surface-2 ${className}`}
      {...props}
    />
  )
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-12 w-full rounded-xl border border-line bg-bg px-4 text-base text-ink outline-none placeholder:text-muted focus:border-accent ${className}`}
      {...props}
    />
  )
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
      className={`relative h-8 w-[52px] shrink-0 rounded-full disabled:opacity-50 ${on ? 'bg-accent' : 'bg-[#3a4250]'}`}
    >
      <span className={`absolute top-1 h-6 w-6 rounded-full transition-all ${on ? 'left-6 bg-bg' : 'left-1 bg-soft'}`} />
    </button>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface p-4 ${className}`}>{children}</div>
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-danger">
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
      <span className="font-display text-[28px] font-bold leading-none tracking-wide">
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
