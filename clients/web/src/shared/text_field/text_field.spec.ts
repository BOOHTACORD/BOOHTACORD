import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const component = readFileSync(new URL('./TextField.vue', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../../design/design_v2_text_field.css', import.meta.url), 'utf8')
const imports = readFileSync(new URL('../../style.css', import.meta.url), 'utf8')
const presentation = readFileSync(new URL('../../design/design_v2_topology_dialog.css', import.meta.url), 'utf8')
const consumer = readFileSync(new URL('../../channel/member_topology/ChannelTopologyActions.vue', import.meta.url), 'utf8')

describe('shared TextField', () => {
  it('associates the label natively and keeps stable unique descriptions', () => {
    expect(component).toContain('useId()')
    expect(component).toContain(':for="fieldId"')
    expect(component).toContain(':id="fieldId"')
    expect(component).toContain(':aria-describedby="describedBy"')
    expect(component).toContain(`:aria-invalid="props.error ? 'true' : undefined"`)
    expect(component).toContain('role="alert"')
    expect(component).toContain('v-bind="attrs"')
  })

  it('owns no validation or request logic and keeps the public focus handle and IME guard', () => {
    expect(component).not.toContain('fetch(')
    expect(component).not.toContain('validCodePointLength')
    expect(component).toContain('defineExpose({ focus })')
    expect(component).toContain('input.value?.focus()')
    expect(component).toContain('let composing = false')
    expect(component).toContain('@compositionstart="onCompositionStart"')
    expect(component).toContain('function onCompositionStart(): void { composing = true }')
  })

  it('never suppresses the shared focus ring and registers the stylesheet', () => {
    expect(styles).not.toContain('outline: none')
    expect(styles).not.toContain('outline: 0')
    expect(imports).toContain("@import './design/design_v2_text_field.css';")
    expect(presentation).not.toContain('input:focus { outline: none;')
  })

  it('serves the create form name field while the form keeps mutation ownership', () => {
    expect(consumer).toContain('<TextField ref="nameInput"')
    expect(consumer).toContain('v-model="name"')
    expect(consumer).toContain('createMemberCategory(name.value, requestId)')
    expect(consumer).toContain('createMemberChannel(categoryId.value, name.value, kind.value, requestId)')
    expect(consumer).not.toContain('topology-dialog-error')
  })
})