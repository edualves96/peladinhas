import { describe, expect, it } from 'vitest'
import styles from './styles.css?raw'

/**
 * The look, as rules that fail when they're broken, so that one screen at a time doesn't drift away from the others.
 * What each rule is for is in docs/DESIGN.md.
 */
const files = Object.entries(import.meta.glob<string>('./**/*.tsx', { query: '?raw', import: 'default', eager: true }))

/** Where a pattern is, as "file: what it found". */
const found = (pattern: RegExp, except: string[] = []) =>
  files.filter(([file]) => !except.some((name) => file.endsWith(`/${name}`))).flatMap(([file, text]) => [...text.matchAll(pattern)].map((m) => `${file}: ${m[0]}`))

describe('the look', () => {
  it('reads every screen', () => expect(files.length).toBeGreaterThan(80))

  it('has six sizes of text and no others', () => {
    // The map draws its own label, black on the map's white.
    expect(found(/\btext-\[[^\]]+\]|\btext-(?:3|4|5|6|7|8|9)xl\b/g, ['MapView.tsx'])).toEqual([])
  })

  it('keeps the smallest size for the menu, counters and the numbers of a table or a chart', () => {
    expect(found(/\btext-xs\b/g, ['bits.tsx', 'DemoBanner.tsx', 'WeekChart.tsx', 'PlayedMatches.tsx', 'UnreadBadge.tsx', 'PositionPicker.tsx', 'parts.tsx'])).toEqual([])
  })

  it('has two corners, and round for what is a circle', () => {
    // A bar of a chart is thinner than the smallest corner.
    expect(found(/\brounded(?:-[a-z]{1,2})?-(?:\[[^\]]+\]|sm|md|[2-4]xl)/g, ['WeekChart.tsx'])).toEqual([])
  })

  it('has two weights besides the normal one', () => expect(found(/\bfont-(?:thin|light|medium|extrabold|black)\b/g)).toEqual([]))

  it('takes its colours from styles.css, except for charts and maps', () => expect(found(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?=['"\]])/gi, ['WeekChart.tsx', 'MapView.tsx'])).toEqual([]))

  it('has no gradients, glass, coloured sides or spaced capitals', () => {
    expect(found(/\bbg-(?:linear|gradient|radial)-|\bbackdrop-blur|\bborder-[lr]-[2-9]\b|(?<!first-letter:)\buppercase\b/g)).toEqual([])
    // The digits of the code are spaced to be read one by one.
    expect(found(/\btracking-(?:wider|widest|\[)/g, ['LoginPage.tsx', 'DemoLoginPage.tsx'])).toEqual([])
  })

  it('keeps the public pages to the same sizes and corners', () => {
    const pages = Object.entries(import.meta.glob<string>(['../site/page.ts', '../site/pages/*.ts'], { query: '?raw', import: 'default', eager: true }))
    expect(pages.length).toBeGreaterThan(5)
    const wrong = (pattern: RegExp, right: string[]) => pages.flatMap(([file, text]) => [...text.matchAll(pattern)].filter((m) => !right.includes(m[1]!)).map((m) => `${file}: ${m[0]}`))
    expect(wrong(/\bfont(?:-size)?:[^;}]*?(\d+)px/g, ['12', '14', '16', '20', '28', '40'])).toEqual([])
    expect(wrong(/\bborder-radius:(\d+)/g, ['0', '8', '12'])).toEqual([])
  })

  it("asks with the app's own box, never with the browser's", () => expect(found(/\bwindow\.(?:confirm|alert|prompt)\(/g)).toEqual([]))
})

const colour = (name: string) => styles.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))![1]!

/** How far apart two colours are, from 1 (the same) to 21 (black and white): WCAG 2.2. */
function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * blue!
  }
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}

describe('the colours', () => {
  const behind = ['bg', 'surface', 'surface-2', 'bar']
  it.each(['ink', 'soft', 'muted', 'accent', 'accent-hover', 'warn', 'warn-ink', 'danger', 'danger-hover'])('%s can be read on every background', (text) => {
    for (const back of behind) expect(contrast(colour(text), colour(back)), `${text} on ${back}`).toBeGreaterThanOrEqual(4.5)
  })

  it('what is written on a colour can be read too', () => {
    for (const [text, back] of [['bg', 'accent'], ['bg', 'accent-hover'], ['warn-ink', 'warn-bg'], ['ok-ink', 'ok-bg']] as const) expect(contrast(colour(text), colour(back)), `${text} on ${back}`).toBeGreaterThanOrEqual(4.5)
  })

  it('the edge of what can be tapped can be seen', () => {
    for (const back of behind) expect(contrast(colour('edge'), colour(back)), `edge on ${back}`).toBeGreaterThanOrEqual(3)
  })
})
