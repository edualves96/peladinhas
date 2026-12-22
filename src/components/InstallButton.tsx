import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { promptInstall, useInstallMode } from '@/lib/install'

function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19h14" />
    </svg>
  )
}

/**
 * "Instalar app". Opens the browser's install dialog where there is one (Chrome, Edge, Android);
 * otherwise shows the steps for this browser (iPhone, Safari on Mac, …). Hidden once installed.
 * - card: a block with a short why, for Início and Perfil.
 * - button: just the button, for the side menu and the login screen.
 */
export function InstallButton({ variant = 'button' }: { variant?: 'card' | 'button' }) {
  const { t } = useTranslation()
  const mode = useInstallMode()
  const [showSteps, setShowSteps] = useState(false)

  if (mode === 'installed') return null

  const button = (
    <button
      type="button"
      onClick={() => (mode === 'prompt' ? void promptInstall() : setShowSteps((s) => !s))}
      aria-expanded={mode === 'prompt' ? undefined : showSteps}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-accent px-4 text-sm font-bold text-accent hover:bg-accent hover:text-bg"
    >
      <DownloadIcon />
      {t('install.button')}
    </button>
  )
  const steps = showSteps && mode !== 'prompt' && (
    <p className="m-0 text-xs leading-relaxed text-soft" role="status">
      {t(mode === 'ios' ? 'install.iosSteps' : 'install.manualSteps')}
    </p>
  )

  if (variant === 'button') {
    return (
      <div className="flex flex-col gap-2">
        {button}
        {steps}
      </div>
    )
  }

  return (
    <section aria-labelledby="install-title" className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface p-3.5">
      <h2 id="install-title" className="m-0 text-[15px] font-bold">
        {t('install.title')}
      </h2>
      <p className="m-0 text-[13px] leading-snug text-muted">{t('install.why')}</p>
      {button}
      {steps}
    </section>
  )
}
