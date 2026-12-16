import { describe, expect, it } from 'vitest'
import { needsIosInstallHint } from './device'

const iphoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const androidChrome =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

describe('needsIosInstallHint', () => {
  it('shows the hint on iPhone in a browser tab', () => {
    expect(needsIosInstallHint(iphoneSafari, false)).toBe(true)
  })

  it('hides it once the app is installed', () => {
    expect(needsIosInstallHint(iphoneSafari, true)).toBe(false)
  })

  it('never shows it on Android', () => {
    expect(needsIosInstallHint(androidChrome, false)).toBe(false)
  })
})
