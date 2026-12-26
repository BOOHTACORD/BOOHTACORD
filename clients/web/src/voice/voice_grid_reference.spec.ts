import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const rows = readFileSync(new URL('../design/voice_participant_screens.css', import.meta.url), 'utf8')

describe('voice participant roster', () => {
  it('uses a single independently scrollable column with growing rows and in-flow trailing controls', () => {
    expect(rows).toMatch(/\.voice-participant-volumes\.participant-list\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
    expect(rows).toMatch(/\.voice-participant-volumes\.participant-list\s*\{[^}]*overflow: auto/)
    expect(rows).toMatch(/\.participant-list \.participant-card-info\s*\{[^}]*min-height: 48px/)
    expect(rows).toMatch(/\.participant-card-name-row\s*\{[^}]*display: grid/)
    expect(rows).not.toMatch(/\.participant-card-menu-trigger\s*\{[^}]*position: absolute/)
    expect(rows).not.toContain('participant-voice-placeholder')
  })
})
