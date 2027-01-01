import { describe, expect, it } from 'vitest'
import pt from '@/locales/pt-PT.json'
import { BASE_PLACES, euros, MAX_PACKS, MAX_TEAMS, MIN_PLACES, MONTH_CENTS, PACK_CENTS, PLACES_PER_PACK, TEAM_SIZES, tournamentCents, TRIAL_DAYS } from '@/lib/prices'
import { CONTACT } from '../../../site/page'
import { GUIDE } from '../../../supabase/functions/coach/guide'

const words = new Set<string>()
;(function collect(node: unknown) {
  if (typeof node === 'string') words.add(node)
  else if (node && typeof node === 'object') Object.values(node).forEach(collect)
})(pt)

/** Not the app's: a menu of the iPhone, a way to say a day, how it should talk, and words it's told to use. */
const OTHERS = ['Adicionar ao ecrã principal', 'Quinta', 'tu', 'equipa', 'telemóvel', 'golo', 'guarda-redes', 'estás a ver', 'ecrã']

describe('what The Coach knows', () => {
  it('only names buttons and menus that are in the app, letter by letter', () => {
    const named = [...GUIDE.matchAll(/«([^»]+)»/g)].map((m) => m[1]!)
    expect(named.length).toBeGreaterThan(50)
    expect([...new Set(named)].filter((name) => !words.has(name) && !OTHERS.includes(name))).toEqual([])
  })

  it('says the real prices', () => {
    for (const sentence of [
      `${TRIAL_DAYS} dias grátis, depois ${euros(MONTH_CENTS)} por mês pela equipa toda, até ${BASE_PLACES} pessoas`,
      `Mais ${euros(PACK_CENTS)} por mês por cada ${PLACES_PER_PACK} lugares extra, até ${TEAM_SIZES[MAX_PACKS]!.people} pessoas`,
      `${euros(tournamentCents(MIN_PLACES))} uma vez, até ${MIN_PLACES} equipas, e mais ${euros(tournamentCents(12) - tournamentCents(10))} por cada 2 equipas a partir daí`,
      `Com 12 são ${euros(tournamentCents(12))}, com 16 são ${euros(tournamentCents(16))} e com ${MAX_TEAMS} são ${euros(tournamentCents(MAX_TEAMS))}`,
    ])
      expect(GUIDE).toContain(sentence)
    // And no others.
    const known = [MONTH_CENTS, PACK_CENTS, ...[10, 12, 16, 32].map(tournamentCents), tournamentCents(12) - tournamentCents(10)].map(euros)
    expect([...GUIDE.matchAll(/€\d+(,\d\d)?/g)].map((m) => m[0]).filter((price) => !known.includes(price))).toEqual([])
  })

  it('sends people to the right address', () => {
    expect(new Set(GUIDE.match(/[\w.]+@[\w.]+\w/g))).toEqual(new Set([CONTACT]))
  })

  // Shorter than this and Anthropic wouldn't keep it ready, which costs ten times more.
  it('is long enough to be kept ready', () => {
    expect(GUIDE.length).toBeGreaterThan(512 * 4)
  })
})
