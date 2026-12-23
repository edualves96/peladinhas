import { describe, expect, it } from 'vitest'
import { isAppleTouch } from './device'

const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

describe('isAppleTouch', () => {
  it('knows an iPhone', () => expect(isAppleTouch(iphone, 5)).toBe(true))
  it('knows an iPad, which says it is a Mac', () => expect(isAppleTouch(mac, 5)).toBe(true))
  it('leaves Macs alone', () => expect(isAppleTouch(mac, 0)).toBe(false))
  it('and Android phones', () => expect(isAppleTouch(android, 5)).toBe(false))
})
