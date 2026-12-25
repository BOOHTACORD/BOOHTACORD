import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

function color(name: string): string {
  const match = tokens.match(new RegExp(`--gc-${name}:\\s*(#[0-9a-fA-F]{6});`))
  if (!match) throw new Error(`Missing six-digit color token: ${name}`)
  return match[1]
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

describe('shared ActionButton semantic pairs', () => {
  it('rejects the original white-on-danger pair the pre-#952 admin override forced', () => {
    // Negative control: the pair rendered as white on --gc-danger (#EF4444, ~3.76:1) must stay
    // below the floor, proving this spec discriminates instead of only confirming dangerSolid.
    expect(contrast('#FFFFFF', color('danger'))).toBeLessThan(4.5)
  })

  it('keeps active label pairs at 4.5:1 across normal, hover and pressed fills', () => {
    const pairs = [
      ['on-accent', 'accent'], ['on-accent', 'accent-hover'], ['on-accent', 'accent-pressed'],
      ['on-danger', 'danger-solid'], ['text-primary', 'surface-hover'],
    ] as const
    for (const [foreground, background] of pairs) {
      expect(contrast(color(foreground), color(background)), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5)
    }
    // Disabled controls composite through the surface opacity (.45/.55) and are recorded
    // separately; rendered states incl. overrides/alpha live in the browser contrast specs.
  })
})

describe('shared ActionButton boundary pairs', () => {
  it('keeps every state edge and pressed fill pair at 3:1 against the surfaces the control can sit on', () => {
    // The create footer paints on the sidebar, the shared confirmation on the raised surface,
    // the admin danger form on the admin surface; state edges and pressed fills must qualify there.
    const pairs = [
      ['border-control', 'sidebar'], ['border-control', 'surface'], ['border-control', 'surface-raised'],
      ['border-control', 'surface-hover'], ['border-control', 'surface-selected'],
      ['accent', 'sidebar'], ['danger', 'sidebar'], ['danger', 'surface'],
      ['danger-text', 'sidebar'], ['danger-text', 'surface'], ['danger-text', 'surface-raised'],
    ] as const
    for (const [foreground, background] of pairs) {
      expect(contrast(color(foreground), color(background)), `${foreground} against ${background}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps the pressed-state label pairs readable', () => {
    expect(contrast(color('on-danger'), color('danger-bg'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color('text-primary'), color('surface-selected'))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('GuildChat dark-theme contrast tokens', () => {
  it('keeps text pairs at 4.5:1 and control pairs at 3:1', () => {
    const textPairs = [
      ['text-primary', 'content'], ['text-primary', 'sidebar'], ['text-primary', 'surface'],
      ['text-secondary', 'content'], ['text-secondary', 'sidebar'], ['text-secondary', 'surface'],
      ['text-muted', 'content'], ['text-muted', 'sidebar'], ['text-muted', 'surface'],
      ['accent-text', 'content'], ['accent-text', 'sidebar'], ['on-accent', 'accent'],
      ['success', 'success-bg'], ['warning', 'warning-bg'], ['danger', 'danger-bg'],
      ['danger-text', 'surface'],
    ] as const
    const controlPairs = [['border-control', 'surface'], ['focus', 'content'], ['accent', 'content']] as const

    for (const [foreground, background] of textPairs) {
      expect(contrast(color(foreground), color(background)), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5)
    }
    for (const [foreground, background] of controlPairs) {
      expect(contrast(color(foreground), color(background)), `${foreground} against ${background}`).toBeGreaterThanOrEqual(3)
    }
  })
})
