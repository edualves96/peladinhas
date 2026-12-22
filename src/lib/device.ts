/** Running as an installed app (home screen), not in a browser tab. */
export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}

/**
 * iPhone/iPad in a browser tab: web push only works once the app is added to the home screen,
 * so we show the "Partilhar › Adicionar ao ecrã principal" hint.
 */
export function needsIosInstallHint(userAgent: string, standalone: boolean): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) && !standalone
}
