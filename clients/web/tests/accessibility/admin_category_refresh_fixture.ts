import { type Locator, type Page, expect } from '@playwright/test'

// The real admin channels shell on the actual Pinia topology store, shared by the category-refresh
// retry specs: AdminPanel -> AdminTopologyControls -> AdminCategoryControls with the real
// useTopologyStore loading as topologyRefreshing and the real @topology-changed -> store.refresh()
// readback route, so the owner admission, the store's in-flight/pending coalescing and the revision
// readback behave as in the product. The store starts at the stale revision-7 topology the rename
// 409 flow conflicts with; the specs own the PATCH/GET route gates.

export const retryOf = (page: Page): Locator => page.locator('.admin-category-controls > button').filter({ hasText: /Повторить обновление списка|Обновляем/ })
export const renameInputOf = (page: Page): Locator => page.locator('input[name="rename-category"]')
export const renameSubmitOf = (page: Page): Locator => page.locator('.admin-category-controls form.admin-topology-form--rename .action-button--primary')
export const inspectorHeadingOf = (page: Page): Locator => page.locator('.admin-topology-inspector > header > h3')

export const refreshTopologyBody = { revision: 8, categories: [{ id: 'qa-category', name: 'Серверное название', position: 0, channels: [] }] }

export const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

export async function mountCategoryRefreshShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const { useTopologyStore } = await import('/src/channel/topology_store.ts')
    const pinia = createPinia()
    const store = useTopologyStore(pinia)
    store.topology = { revision: 7, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }] }
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: store.topology?.categories ?? [], revision: store.topology?.revision ?? 0, section: 'channels', topologyRefreshing: store.loading, onTopologyChanged: () => { void store.refresh() } })
        ])
      ])
    ]) }).use(pinia).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.locator('.admin-category-controls')).toBeVisible()
}