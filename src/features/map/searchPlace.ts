import type { Point } from '@/data/players'

// Finds an address or a place by name with Photon (https://photon.komoot.io), which uses OpenStreetMap.
// It's a free public service for occasional use: it's only asked when someone presses "Procurar", never
// while they type. If it's down, tapping on the map still works.

export interface Place extends Point {
  /** "Campo do Bairro" */
  name: string
  /** "Rua A, Lisboa" */
  detail: string
}

interface PhotonAnswer {
  features?: { geometry?: { coordinates?: [number, number] }; properties?: Partial<Record<'name' | 'street' | 'housenumber' | 'district' | 'locality' | 'city' | 'county' | 'state' | 'country', string>> }[]
}

export function toPlaces({ features = [] }: PhotonAnswer): Place[] {
  const places = features.flatMap(({ geometry, properties: p = {} }) => {
    const [lon, lat] = geometry?.coordinates ?? []
    const street = [p.street, p.housenumber].filter(Boolean).join(' ')
    const name = p.name || street
    if (typeof lat !== 'number' || typeof lon !== 'number' || !name) return []
    const around = [p.name ? street : '', p.district ?? p.locality, p.city ?? p.county, p.country === 'Portugal' ? '' : p.country]
    const detail = [...new Set(around.filter((x): x is string => !!x && x !== name))].join(', ')
    return [{ lat, lon, name, detail }]
  })
  // The same street often comes back in several pieces.
  return places.filter((p, i) => places.findIndex((q) => q.name === p.name && q.detail === p.detail) === i)
}

export async function searchPlace(text: string, near: Point): Promise<Place[]> {
  const query = new URLSearchParams({ q: text.trim(), limit: '6', lat: near.lat.toFixed(1), lon: near.lon.toFixed(1) })
  const response = await fetch(`https://photon.komoot.io/api/?${query}`, { signal: AbortSignal.timeout(10_000), referrerPolicy: 'origin' })
  if (!response.ok) throw new Error(`photon: ${response.status}`)
  return toPlaces((await response.json()) as PhotonAnswer)
}
