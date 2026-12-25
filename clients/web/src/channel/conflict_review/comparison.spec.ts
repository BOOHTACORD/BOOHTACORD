import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import Comparison from './Comparison.vue'

const review = { before: 'Старое имя', current: 'Серверное имя', proposed: 'Моё изменение', ready: true }

describe('conflict review comparison', () => {
  it('renders the decision pair through the shared ActionButton contract', async () => {
    const html = await renderToString(createSSRApp(Comparison, review))
    expect(html).toContain('action-button--secondary')
    expect(html).toContain('type="button"')
    expect(html).toContain('Обновить сравнение')
    // The busy label is reserved in the idle markup so the pending swap never resizes the control.
    expect(html).toContain('Обновляем…')
    // The reviewed apply is the shared primary with its own reserved busy pair; the discard stays
    // a single-label secondary that never reserves a busy pair.
    expect(html).toContain('Применяем…')
    expect(html.match(/action-button--primary/g)).toHaveLength(1)
    expect(html.match(/action-button--secondary/g)).toHaveLength(2)
    expect(html.match(/action-button__label--hidden/g)).toHaveLength(2)
    expect(html).toContain('class="action-button__label">Принять серверные данные')
    expect(html).toContain('Проверено — применить моё изменение')
  })

  it('holds the admitted reviewed apply busy through applyBusy only and keeps the refresh idle-labelled', async () => {
    const html = await renderToString(createSSRApp(Comparison, { ...review, busy: true, applyBusy: true }))
    // The explicitly admitted reviewed mutation owns the busy announcement; the shared busy gate
    // alone only disables the family, so the refresh and the discard stay disabled with their
    // idle visible labels and no aria-busy, and an unrelated owner loading flag never claims it.
    expect(html.match(/aria-busy="true"/g)).toHaveLength(1)
    expect(html).toContain('class="action-button__label">Обновить сравнение')
    expect(html).toContain('class="action-button__label">Применяем…')
    expect(html.match(/disabled/g)?.length).toBeGreaterThanOrEqual(3)
  })

  it('keeps the reviewed apply idle-labelled while the shared gate is busy without an admitted apply', async () => {
    const html = await renderToString(createSSRApp(Comparison, { ...review, busy: true }))
    // The shared parent gate disables the decision family without announcing a write: only the
    // owner's explicit applyBusy marks the actually admitted reviewed mutation, so an unrelated
    // owner loading flag never paints the apply busy pair or aria-busy on a control issuing no
    // request. The three disabled controls keep their honest idle labels.
    expect(html.match(/aria-busy/g)).toBeNull()
    expect(html.match(/disabled/g)).toHaveLength(3)
    expect(html).toContain('class="action-button__label">Проверено — применить моё изменение')
  })

  it('holds the decisions on the owner readback admission without announcing a second busy', async () => {
    const html = await renderToString(createSSRApp(Comparison, { ...review, refreshBusy: true, refreshDisabled: true }))
    expect(html).toContain('aria-busy="true"')
    expect(html.match(/aria-busy="true"/g)).toHaveLength(1)
    expect(html.match(/disabled/g)).toHaveLength(3)
    expect(html).toContain('class="action-button__label">Принять серверные данные')
  })

  it('gates the decision pair on refreshBusy alone', async () => {
    const html = await renderToString(createSSRApp(Comparison, { ...review, refreshBusy: true }))
    expect(html).toContain('aria-busy="true"')
    expect(html.match(/aria-busy="true"/g)).toHaveLength(1)
    expect(html.match(/disabled/g)).toHaveLength(3)
  })

  it('keeps the decisions disabled until the review is ready', async () => {
    const html = await renderToString(createSSRApp(Comparison, { ...review, ready: false }))
    expect(html.match(/disabled/g)).toHaveLength(2)
    expect(html).not.toContain('aria-busy')
  })
})
