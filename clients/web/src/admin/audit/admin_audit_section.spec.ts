import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import AdminAuditSection from './AdminAuditSection.vue'

// The audit read family shares the accepted ActionButton contract: the header refresh renders
// through the shared secondary ActionButton with the reserved «Обновляем…» busy pair over the
// unchanged idle name, the idle render never announces a busy read, and the earlier-page control
// stays absent until a real cursor exists (its reserved pair is proven by the held browser runs).
describe('administrator audit load controls', () => {
  it('renders the header refresh through the shared secondary ActionButton with a reserved busy pair', async () => {
    const html = await renderToString(createSSRApp(AdminAuditSection))
    expect(html).toContain('action-button action-button--secondary')
    expect(html).toContain('Обновляем…')
    expect(html).not.toContain('aria-busy')
    expect(html).not.toContain('Показать более ранние')
  })
})