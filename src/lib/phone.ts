/** A number as people write it, ready to keep: "912 345 678" and "00351 912345678" become "+351912345678". Null if it isn't one. */
export function parsePhone(text: string): string | null {
  const typed = text.replace(/[\s().-]/g, '').replace(/^00/, '+')
  // Without a country, it's a Portuguese one: 9 digits, starting with 2 at home and 9 on a mobile.
  const full = /^[29]\d{8}$/.test(typed) ? `+351${typed}` : typed
  if (full.startsWith('+351')) return /^\+351[29]\d{8}$/.test(full) ? full : null
  return /^\+[1-9]\d{7,14}$/.test(full) ? full : null
}

/** "912 345 678", or the whole number when it's from another country. */
export const showPhone = (phone: string) => phone.replace(/^\+351(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

/** Portuguese numbers that start with 2 are at home, without WhatsApp. For other countries we can't tell. */
export const isMobile = (phone: string) => !phone.startsWith('+3512')

export const whatsappUrl = (phone: string) => `https://wa.me/${phone.slice(1)}`
