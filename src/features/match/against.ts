import type { TFunction } from 'i18next'

/** "Contra Domingueiros", or "Adversário por definir" while nobody has accepted. Once it's played, they played someone. */
export const against = (t: TFunction, opponent: string | null, played = false) => (opponent ? t('match.against', { opponent }) : t(played ? 'match.kind' : 'match.noOpponent'))
