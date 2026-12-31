// Torneios externos (M18): tournaments played outside 5aside, written by the Gestores for everyone with an account to see.

export interface ExternalTournamentVM {
  id: string
  name: string
  /** The pavilion and the town. */
  place: string
  firstDay: string
  /** The same as the first when it's a single day. */
  lastDay: string
  link: string | null
  info: string
}

/** What someone wrote or pasted, as a web address: "exemplo.pt/taca" gets its https. Null when it can't be one. */
export function toLink(text: string): string | null {
  const trimmed = text.trim()
  if (/\s/.test(trimmed)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    // With a name before the @, it's an email or a trick.
    return /.\../.test(url.hostname) && !url.username ? url.href : null
  } catch {
    return null
  }
}

/** "exemplo.pt": where a link goes. */
export const siteOf = (link: string) => new URL(link).hostname.replace(/^www\./, '')
