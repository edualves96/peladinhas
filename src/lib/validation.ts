export function normaliseEmail(value: string): string {
  return value.trim().toLowerCase()
}

/** Deliberately loose: the real check is the code we email. */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

/** Keeps only digits, at most `length` of them (pasted codes often carry spaces). */
export function onlyDigits(value: string, length = 6): string {
  return value.replace(/\D/g, '').slice(0, length)
}

export function isValidDisplayName(value: string): boolean {
  const length = value.trim().length
  return length >= 2 && length <= 40
}
