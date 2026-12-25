import { createSSRApp } from 'vue'
import { createPinia } from 'pinia'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

import AdminTopologyControls from './AdminTopologyControls.vue'
import AdminChannelRename from './AdminChannelRename.vue'
import AdminChannelMove from './AdminChannelMove.vue'
import AdminChannelOrder from './AdminChannelOrder.vue'
import AdminTextArchive from './AdminTextArchive.vue'

const categories = [
  { id: 'cat-a', name: 'Игры', position: 0, channels: [
    { id: 'voice-a', name: 'Команда', kind: 'VOICE' as const, position: 0, admissionClosed: false },
  ] },
  { id: 'cat-b', name: 'Общее', position: 1, channels: [] },
]

const textCategories = [
  { id: 'cat-a', name: 'Игры', position: 0, channels: [
    { id: 'text-a', name: 'Чат команды', kind: 'TEXT' as const, position: 0, admissionClosed: false },
  ] },
]

describe('administrator topology inspector', () => {
  it('offers the selected channel description editor inside the inspector', () => {
    const source = readFileSync(new URL('./AdminTopologyControls.vue', import.meta.url), 'utf8')
    expect(source).toContain('<AdminChannelDescription :channel-id="selectedId" :description="selectedChannel.description" :revision="revision"')
  })
  it('renders one selectable tree beside the selected-object inspector', async () => {
    const app = createSSRApp(AdminTopologyControls, { categories, revision: 7 })
    app.use(createPinia())
    const html = await renderToString(app)
    expect(html).toContain('Структура разделов и каналов')
    expect(html).toContain('admin-topology-inspector')
    expect(html).toContain('Выбрать голосовой канал Команда')
  })

  it('binds channel editors to the selected ID without duplicate object selects', async () => {
    for (const [component, visible] of [
      [AdminChannelRename, 'Команда'], [AdminChannelMove, 'голосовым'], [AdminChannelOrder, 'Команда'],
    ] as const) {
      const html = await renderToString(createSSRApp(component, { categories, revision: 7, channelId: 'voice-a' }))
      expect(html).not.toContain('name="rename-channel"')
      expect(html).not.toContain('name="move-channel"')
      expect(html).not.toContain('name="order-channel"')
      expect(html).toContain(visible)
    }
  })

  it('renders the destructive archive submit through the shared ActionButton contract', async () => {
    const html = await renderToString(createSSRApp(AdminTextArchive, { accountId: 'account-1', categories: textCategories, revision: 7, channelId: 'text-a' }))
    expect(html).toContain('action-button--destructive')
    expect(html).toContain('type="submit"')
    expect(html).toContain('Архивировать канал')
    // The busy label is reserved in the idle markup so the pending swap never resizes the control.
    expect(html).toContain('Архивируем…')
  })
})
