import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the channel-rename readback retry specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the channels section, the actual useTopologyStore loading as topologyRefreshing
// and the real @topology-changed -> store.refresh() readback route, so the owner admission, the
// store's in-flight/pending coalescing and the revision readback behave as in the product. The
// store starts at the stale revision-7 topology the rename 409 flow conflicts with; the specs own
// the PATCH/GET route gates.

export const initialTopology = () => ({ revision: 7, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [{ id: 'qa-channel', name: 'QA канал', kind: 'TEXT', position: 0, description: 'Описание', admissionClosed: false }] }] })
export const serverTopology = (name: string) => ({ revision: 8, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [{ id: 'qa-channel', name, kind: 'TEXT', position: 0, description: 'Описание', admission_closed: false, unread_count: 0, mention_count: 0 }] }] })

export const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

export const renameFormOf = (page: Page): Locator => page.locator('.admin-topology-inspector > form.admin-topology-form--rename').filter({ has: page.locator('input[name="channel-new-name"]') })
export const renameInputOf = (page: Page): Locator => page.locator('input[name="channel-new-name"]')
export const renameSubmitOf = (page: Page): Locator => renameFormOf(page).locator('button[type="submit"]')
export const retryOf = (page: Page): Locator => renameFormOf(page).locator(':scope > button[type="button"]')
export const comparisonOf = (page: Page): Locator => renameFormOf(page).getByRole('region', { name: 'Сравнение конфликтующих изменений' })
export const compareRefreshOf = (page: Page): Locator => comparisonOf(page).locator('button').filter({ hasText: /Обновить сравнение|Обновляем/ })

export async function mountRenameRefreshShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async ({ scale, initial }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const { useTopologyStore } = await import('/src/channel/topology_store.ts')
    const pinia = createPinia(), store = useTopologyStore(pinia)
    store.topology = initial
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
  }, { scale: options.scale ?? 1, initial: initialTopology() })
  const channel = page.getByRole('button', { name: 'Выбрать текстовый канал QA канал', exact: true })
  await expect(channel).toBeVisible()
  await channel.click()
  await expect(page.locator('input[name="channel-new-name"]')).toBeVisible()
}