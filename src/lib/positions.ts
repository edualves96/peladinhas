// Where someone likes to play. The goalkeeper is the same in both games; "any" is any
// position except goalkeeper. The database checks the same list (profiles.position).

export const FOOTBALL_POSITIONS = ['def', 'mid', 'fwd'] as const
export const FUTSAL_POSITIONS = ['fixo', 'ala', 'pivo'] as const
export const POSITIONS = ['gk', 'any', ...FOOTBALL_POSITIONS, ...FUTSAL_POSITIONS] as const

export type Position = (typeof POSITIONS)[number]

/** Reads a stored value safely: an unknown one (from a newer version of the app) counts as none. */
export const toPosition = (value: string | null | undefined): Position | null => POSITIONS.find((p) => p === value) ?? null
