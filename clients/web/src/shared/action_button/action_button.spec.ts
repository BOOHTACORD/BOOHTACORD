import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

import ActionButton from './ActionButton.vue'

const component = readFileSync(new URL('./ActionButton.vue', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../../design/design_v2_action_button.css', import.meta.url), 'utf8')
const imports = readFileSync(new URL('../../style.css', import.meta.url), 'utf8')
const confirmation = readFileSync(new URL('../../channel/AdminConfirmation.vue', import.meta.url), 'utf8')
const actions = readFileSync(new URL('../../channel/member_topology/ChannelTopologyActions.vue', import.meta.url), 'utf8')
const archive = readFileSync(new URL('../../channel/AdminTextArchive.vue', import.meta.url), 'utf8')
const voiceClose = readFileSync(new URL('../../channel/AdminVoiceClose.vue', import.meta.url), 'utf8')

describe('shared ActionButton', () => {
  it('renders the public variants with native type, busy announcement and accessible label', async () => {
    const idle = await renderToString(createSSRApp(ActionButton, { variant: 'primary', label: 'Создать канал' }))
    expect(idle).toContain('action-button--primary')
    expect(idle).toContain('type="button"')
    expect(idle).toContain('action-button__label')
    expect(idle).toContain('Создать канал')
    expect(idle).not.toContain('aria-busy')
    expect(idle).not.toContain('disabled')

    const busy = await renderToString(createSSRApp(ActionButton, { variant: 'destructive', label: 'Архивировать канал', type: 'submit', busy: true, disabled: true }))
    expect(busy).toContain('action-button--destructive')
    expect(busy).toContain('type="submit"')
    expect(busy).toContain('aria-busy="true"')
    expect(busy).toContain('disabled')
    expect(busy).toContain('Архивировать канал')

    const secondary = await renderToString(createSSRApp({ render: () => h(ActionButton, { variant: 'secondary', label: 'Отмена' }, { icon: () => h('span', { class: 'qa-icon' }) }) }))
    expect(secondary).toContain('action-button--secondary')
    expect(secondary).toContain('aria-hidden="true"')
    expect(secondary).toContain('action-button__icon')
  })

  it('reserves the busy label beside the idle label so the busy swap never resizes the control', async () => {
    const idle = await renderToString(createSSRApp(ActionButton, { variant: 'destructive', label: 'Архивировать канал', busyLabel: 'Архивируем…' }))
    expect(idle).toContain('<span class="action-button__label">Архивировать канал</span>')
    expect(idle).toContain('<span class="action-button__label--hidden action-button__label" aria-hidden="true">Архивируем…</span>')
    expect(idle).toContain('action-button__labels')
    const busy = await renderToString(createSSRApp(ActionButton, { variant: 'destructive', label: 'Архивировать канал', busyLabel: 'Архивируем…', busy: true, disabled: true }))
    expect(busy).toContain('<span class="action-button__label--hidden action-button__label" aria-hidden="true">Архивировать канал</span>')
    expect(busy).toContain('<span class="action-button__label">Архивируем…</span>')
    // Without a busy label the DOM keeps the single-label shape and no hidden class appears.
    const plain = await renderToString(createSSRApp(ActionButton, { variant: 'primary', label: 'Создать канал' }))
    expect(plain).not.toContain('action-button__label--hidden')
    expect(plain).not.toContain('action-button__labels')
  })

  it('keeps the accessible name independent of the stylesheet and never overrides a caller label', async () => {
    const idle = await renderToString(createSSRApp(ActionButton, { variant: 'secondary', label: 'Проверить микрофон', busyLabel: 'Запрос доступа…' }))
    expect(idle).toContain('>Проверить микрофон</span>')
    expect(idle).toContain('aria-hidden="true">Запрос доступа…</span>')
    const busy = await renderToString(createSSRApp(ActionButton, { variant: 'secondary', label: 'Проверить микрофон', busyLabel: 'Запрос доступа…', busy: true }))
    expect(busy).toContain('>Запрос доступа…</span>')
    expect(busy).toContain('aria-hidden="true">Проверить микрофон</span>')
    const labelled = await renderToString(createSSRApp(ActionButton, { variant: 'secondary', label: 'Проверить микрофон', busyLabel: 'Запрос доступа…', 'aria-label': 'Своё имя' }))
    expect(labelled).toContain('aria-label="Своё имя"')
  })

  it('keeps the busy gate inside the component and owns no command, API or dialog logic', () => {
    expect(component).toContain('defineOptions({ inheritAttrs: false })')
    expect(component).toContain('v-bind="passThrough"')
    expect(component).toContain('@click="intercept"')
    expect(component).toContain('if (props.busy) { event.preventDefault(); event.stopImmediatePropagation(); return }')
    expect(component).toContain(`:aria-busy="props.busy ? 'true' : undefined"`)
    expect(component).toContain('defineExpose({ focus')
    expect(component).not.toContain('fetch(')
  })

  it('never suppresses the shared focus ring, registers the stylesheet and paints only tokens', () => {
    expect(styles).not.toContain('outline: none')
    expect(styles).not.toContain('outline: 0')
    expect(imports).toContain("@import './design/design_v2_action_button.css';")
    for (const token of ['var(--gc-danger-solid)', 'var(--gc-on-danger)', 'var(--gc-danger)', 'var(--gc-danger-text)', 'var(--gc-danger-bg)', 'var(--gc-accent)', 'var(--gc-accent-hover)', 'var(--gc-accent-pressed)', 'var(--gc-on-accent)', 'var(--gc-border-control)', 'var(--gc-text-primary)', 'var(--gc-surface-hover)', 'var(--gc-surface-selected)']) {
      expect(styles, token).toContain(token)
    }
    expect(styles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })

  it('migrates the real consumers while mutation, revision and focus logic stay untouched', () => {
    expect(confirmation).toContain('variant="secondary"')
    expect(confirmation).toContain('variant="destructive"')
    expect(confirmation).toContain('autofocus')
    expect(confirmation).toContain('@click="settle(false)"')
    expect(confirmation).toContain('@click="settle(true)"')
    expect(actions).toContain('variant="secondary"')
    expect(actions).toContain('variant="primary"')
    expect(actions).toContain('type="submit"')
    expect(actions).toContain(':busy="busy"')
    // Packet 3a (#956 U15 B): the create mutation is now driven through the composed attempt/gate feedback leaf.
    // Packet 3a review: the attempt is admitted before submit's first await and dispatched through the same leaf.
    expect(actions).toContain('create.admit(props.accountId, kind.value, categoryId.value, name.value)')
    expect(actions).toContain('create.run(attempt)')
    expect(archive).toContain('variant="destructive"')
    expect(archive).toContain(':busy="editor.pending.value"')
    expect(archive).toContain('label="Архивировать канал"')
    expect(archive).toContain('busy-label="Архивируем…"')
    expect(voiceClose).toContain('variant="destructive"')
    expect(voiceClose).toContain(':busy="editor.pending.value"')
    expect(voiceClose).toContain('label="Закрыть вход"')
    expect(voiceClose).toContain('busy-label="Закрываем вход…"')
    expect(actions).toContain('busy-label="Создаём…"')
  })
})