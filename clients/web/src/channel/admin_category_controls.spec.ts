import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import AdminCategoryControls from './AdminCategoryControls.vue'

describe('administrator category controls', () => {
  it('offers labelled keyboard-operable reorder and rename controls for the selected category', async () => {
    const app = createSSRApp(AdminCategoryControls, {
      revision: 7, selectedCategoryId: 'cat-b', categories: [
        { id: 'cat-a', name: 'Первая', position: 0, channels: [] },
        { id: 'cat-b', name: 'Вторая', position: 1, channels: [] },
      ],
    })
    const html = await renderToString(app)
    expect(html).toContain('Новое название раздела')
    expect(html).toContain('value="Вторая"')
    expect(html).toContain('aria-label="Переместить раздел «Вторая» выше"')
    expect(html).toContain('aria-label="Переместить раздел «Вторая» ниже"')
    expect(html).toContain('type="button"')
    expect(html).toContain('id="category-status"')
    expect(html).toContain('id="category-error"')
    expect(html).toContain('tabindex="-1"')
    expect(html).toContain('role="alert"')
  })

  it('renders the category create submit through the shared ActionButton contract', async () => {
    const app = createSSRApp(AdminCategoryControls, {
      revision: 7, selectedCategoryId: 'cat-b', categories: [
        { id: 'cat-a', name: 'Первая', position: 0, channels: [] },
        { id: 'cat-b', name: 'Вторая', position: 1, channels: [] },
      ],
    })
    const html = await renderToString(app)
    expect(html).toContain('action-button--primary')
    expect(html).toContain('type="submit"')
    expect(html).toContain('Создать раздел')
    // The busy label is reserved in the idle markup so the pending swap never resizes the control.
    expect(html).toContain('Создаём…')
    expect(html).not.toContain('aria-busy')
  })

  it('renders the category rename submit through the shared ActionButton contract', async () => {
    const app = createSSRApp(AdminCategoryControls, {
      revision: 7, selectedCategoryId: 'cat-b', categories: [
        { id: 'cat-a', name: 'Первая', position: 0, channels: [] },
        { id: 'cat-b', name: 'Вторая', position: 1, channels: [] },
      ],
    })
    const html = await renderToString(app)
    const start = html.indexOf('admin-topology-form--rename')
    const renameForm = html.slice(start, html.indexOf('</form>', start))
    expect(renameForm).toContain('action-button--primary')
    expect(renameForm).toContain('type="submit"')
    expect(renameForm).toContain('Переименовать раздел')
    expect(renameForm).toContain('Переименовываем…')
    expect(renameForm).not.toContain('>Переименовать раздел</button>')
    expect(html).toContain('action-button--secondary')
    expect(html).toContain('>Выше</span>')
    expect(html).toContain('>Ниже</span>')
    expect(html).toContain('Перемещаем…')
    expect(html).not.toContain('aria-busy')
  })

  it('renders the category delete trigger through the shared destructive ActionButton contract', async () => {
    const app = createSSRApp(AdminCategoryControls, {
      revision: 7, selectedCategoryId: 'cat-b', categories: [
        { id: 'cat-a', name: 'Первая', position: 0, channels: [] },
        { id: 'cat-b', name: 'Вторая', position: 1, channels: [] },
      ],
    })
    const html = await renderToString(app)
    // The confirmation dialog owns the other destructive paint, so the trigger is pinned by its
    // reserved busy label and by no longer painting the label directly in the native button.
    expect(html).toContain('Удаляем…')
    expect(html).not.toContain('>Удалить пустой раздел</button>')
    expect(html).toContain('action-button--destructive')
    expect(html).not.toContain('aria-busy')
  })
})
