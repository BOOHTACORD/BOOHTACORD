import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const shell = readFileSync(new URL('./DialogShell.vue', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../../design/design_v2_dialog_shell.css', import.meta.url), 'utf8')
const imports = readFileSync(new URL('../../style.css', import.meta.url), 'utf8')

describe('shared adaptive dialog shell', () => {
  it('exposes explicit header, body and footer regions without owning domain state', () => {
    expect(shell).toContain('class="dialog-shell__header"')
    expect(shell).toContain('class="dialog-shell__body"')
    expect(shell).toContain('class="dialog-shell__footer"')
    expect(shell).toContain('<slot name="header" />')
    expect(shell).toContain('<slot name="footer" />')
    expect(shell).not.toContain('defineProps')
    expect(shell).not.toContain('fetch(')
  })

  it('keeps the chrome pinned, the body the bounded scroller and the stylesheet registered', () => {
    expect(styles).toContain('.dialog-shell__header { flex: 0 0 auto; }')
    expect(styles).toContain('.dialog-shell__body { min-height: 0; flex: 1 1 auto; overflow-y: auto;')
    expect(styles).toContain('.dialog-shell__footer { flex: 0 0 auto; }')
    expect(imports).toContain("@import './design/design_v2_dialog_shell.css';")
  })

  it('falls back to whole-surface scrolling when the viewport cannot fit the chrome', () => {
    expect(styles).toContain('@media (max-height: 320px)')
    expect(styles).toContain(':is(dialog, .topology-dialog):has(.dialog-shell__body) { overflow-y: auto; }')
  })
})