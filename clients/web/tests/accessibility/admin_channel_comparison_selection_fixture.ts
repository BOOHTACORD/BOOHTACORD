import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the selection-change regressions of the shared comparison
// decisions: the real .main > .workspace-main-layout > .workspace-main-panel--admin chain with the
// real SettingsWorkspaceHeader and AdminPanel on the channels section over the actual useTopologyStore,
// three TEXT channels in one category at revision 7 with the middle one selected through the real
// tree, so a held reviewed mutation can be completed after the tree selection moves. The real
// @topology-changed -> store.refresh() readback route, the real topologyRefreshing prop and the
// real revision sync run as in the product; the specs own the mutation/GET route gates.

export const selectionTopology = (revision: number, name: string, ids = ['qa-a', 'qa-channel', 'qa-c']) => ({
  revision,
  categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: ids.map((id, position) => ({
    id, name: id === 'qa-channel' ? name : id === 'qa-a' ? 'Канал А' : 'Канал В', kind: 'TEXT', position, description: 'Описание', admissionClosed: false })) }]
})

// The GET route answers in the server wire shape the topology client validates (admission_closed,
// unread_count, mention_count), exactly like the accepted rename/order fixtures; the store presets
// above use the parsed client shape directly.
export const selectionServerTopology = (revision: number, name: string, ids = ['qa-a', 'qa-channel', 'qa-c']) => ({
  revision,
  categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: ids.map((id, position) => ({
    id, name: id === 'qa-channel' ? name : id === 'qa-a' ? 'Канал А' : 'Канал В', kind: 'TEXT', position, description: 'Описание', admission_closed: false, unread_count: 0, mention_count: 0 })) }]
})

export async function mountComparisonSelectionShell(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/')
  await page.evaluate(async initial => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const { useTopologyStore } = await import('/src/channel/topology_store.ts')
    const pinia = createPinia(), store = useTopologyStore(pinia)
    store.topology = initial
    document.body.innerHTML = '<div id="mount"></div>'
    ;(window as unknown as Record<string, unknown>).__qaTopology = store
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: store.topology?.categories ?? [], revision: store.topology?.revision ?? 0, section: 'channels', topologyRefreshing: store.loading, onTopologyChanged: () => { void store.refresh() } })
        ])
      ])
    ]) }).use(pinia).mount('#mount')
  }, selectionTopology(7, 'QA канал'))
  await selectSelectionChannel(page, 'QA канал')
  await expect(selectionInspectorOf(page)).toHaveText('QA канал')
}

export const selectSelectionChannel = (page: Page, name: string): Promise<void> => page.getByRole('button', { name: `Выбрать текстовый канал ${name}`, exact: true }).click()
export const selectionInspectorOf = (page: Page): Locator => page.locator('.admin-topology-inspector > header > h3')
export const comparisonSelectionOf = (page: Page): Locator => page.getByRole('region', { name: 'Сравнение конфликтующих изменений' })
export const selectionApplyOf = (page: Page): Locator => comparisonSelectionOf(page).locator('button').filter({ hasText: /Проверено — применить моё изменение|Применяем/ })
export const selectionSettled = (page: Page): Promise<unknown> => page.waitForFunction(() => !(window as unknown as { __qaTopology?: { loading: boolean } }).__qaTopology?.loading)
export const blurActive = (page: Page): Promise<unknown> => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
export const activeTagOf = (page: Page): Promise<string> => page.evaluate(() => document.activeElement?.tagName ?? '')