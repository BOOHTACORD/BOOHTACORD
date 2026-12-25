import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const component = readFileSync(new URL('./ChannelTopologyActions.vue', import.meta.url), 'utf8')
const feedback = readFileSync(new URL('./topology_create_feedback.ts', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../../design/design_v2_overlays.css', import.meta.url), 'utf8')
const presentation = readFileSync(new URL('../../design/design_v2_topology_dialog.css', import.meta.url), 'utf8')

describe('Design V2 topology creation dialog', () => {
  it('labels channel and category creation while keeping server mutation handlers', () => {
    for (const text of ['Создать канал', 'Создать раздел', 'Название канала', 'Название раздела', 'Раздел', 'Отмена']) expect(component).toContain(text)
    // Packet 3a (#956 U15 B): the create mutation moved behind the attempt/gate feedback leaf. The owner
    // admits an immutable attempt and drives it through create.run; the leaf keeps the server calls.
    // Packet 3a review: the attempt and the generation fence are captured before submit's first await,
    // so a same-tick account switch can never let the old activation dispatch into the new context.
    expect(component).toContain('create.admit(props.accountId, kind.value, categoryId.value, name.value)')
    expect(component).toContain('create.run(attempt)')
    expect(feedback).toContain('createMemberCategory(attempt.name, attempt.nonce, request)')
    expect(feedback).toContain('createMemberChannel(attempt.categoryId, attempt.name, attempt.kind, attempt.nonce, request)')
    expect(component).toContain('props.permissions')
    expect(component).toContain('@keydown.esc.stop.prevent="close()"')
    expect(component).toContain('@keydown.stop="containModalTab($event, dialogForm)"')
    expect(component).toContain('opener.value?.focus()')
  })

  it('lets the creation surface grow with content inside the viewport instead of a fixed handoff height', () => {
    expect(styles).not.toContain('height: 513px;')
    expect(styles).not.toContain('height: min(530px, calc(100dvh - 32px));')
    expect(presentation).toContain('.topology-dialog { display: flex; width: min(480px, calc(100vw - 32px)); max-height: calc(100dvh - 32px);')
    expect(presentation).not.toContain('height: 530px;')
  })

  it('offers channel kinds as a permission-aware segmented control and orders the form like R08/R09', () => {
    expect(component).toContain('class="topology-kind-selector"')
    expect(component).toContain('class="topology-dialog-description"')
    expect(component).toContain('class="topology-dialog-fields"')
    expect(component).toContain('class="topology-dialog-actions"')
    expect(component).toContain('permittedKinds()')
    expect(presentation).toContain('.topology-dialog { display: flex;')
    expect(presentation).toContain('margin-top: auto; border-top:')
    expect(presentation).toContain('.topology-dialog-header { position: relative; min-height: 36px; margin: 30px 20px 0; }')
    expect(presentation).toContain('.topology-dialog-header button { position: absolute; top: -2px; right: 0; width: 44px; height: 44px; }')
  })

  it('uses the handoff speaker outline for a voice channel', () => {
    expect(component).toContain('M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14')
  })

  it('keeps the shared shell as the only header element of the creation surface', () => {
    expect(component).toContain('<div class="topology-dialog-header">')
    expect(component).not.toContain('<header class="topology-dialog-header">')
  })

  it('hides background message controls while the creation dialog owns the screen', () => {
    expect(presentation).toContain('body:has(.topology-dialog-backdrop) .message-actions-toggle { visibility: hidden; }')
  })

  it('uses the handoff sidebar surface for channel and category fields', () => {
    expect(presentation).toContain('color: var(--gc-text-primary); background: var(--gc-sidebar); font-size: 0.875rem;')
  })
})
