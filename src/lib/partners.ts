// Who supports 5aside, and the tournaments and pitches 5aside supports. Nobody yet: the page of sponsors shows open spots.
// The pictures go in site/images. See docs/SPONSORS.md before adding anyone.

export interface Partner {
  name: string
  url: string
  /** One line: what they do, or what 5aside gave. */
  text: string
  /** A file of site/images, with a transparent or dark background. */
  logo?: string
}

/** Shown on /patrocinios, on the home page before the login, and at the foot of the public pages. */
export const SPONSORS: Partner[] = []

/** Tournaments and places to play that 5aside supports. Only on /patrocinios. */
export const SUPPORTED: Partner[] = []
