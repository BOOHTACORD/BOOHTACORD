import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the channel-order leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the channels section, three TEXT channels in one category at revision 7 with the
// middle one selected through the real tree, so both directed commands are admissible. A topology
// change only bumps a window counter — like the real workspace refetch after @changed without a
// server topology — and applyServerOrder delivers the refetch result (the ids in their new order +
// a fresh revision), so the specs prove the unchanged changed event and the 409 readback. The
// fixture base revision is 7; the order PUT route is installed by each spec.

const orderForm = '.admin-channel-order'
export const orderGroupOf = (page: Page): Locator => page.locator(`${orderForm} .admin-category-order`)
export const orderUpOf = (page: Page): Locator => orderGroupOf(page).getByRole('button', { name: 'Переместить канал «QA канал» выше', exact: true })
export const orderDownOf = (page: Page): Locator => orderGroupOf(page).getByRole('button', { name: 'Переместить канал «QA канал» ниже', exact: true })
export const orderComparisonOf = (page: Page): Locator => page.locator(orderForm).getByRole('region', { name: 'Сравнение конфликтующих изменений' })
export const orderErrorOf = (page: Page): Locator => page.locator(orderForm).locator('.admin-topology-error')
export const orderStatusOf = (page: Page): Locator => page.locator(orderForm).locator('.admin-topology-status')
export const orderSelectionOf = (page: Page): Locator => page.locator('.admin-topology-inspector > header > h3')

export const channelOrderChangesOf = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __channelOrderChanges?: number }).__channelOrderChanges ?? 0)

export async function applyServerOrder(page: Page, ids: string[], revision: number): Promise<void> {
  await page.evaluate(({ ids, revision }) => {
    const qa = window as unknown as { __applyOrderTopology?: (ids: string[], revision: number) => void }
    qa.__applyOrderTopology?.(ids, revision)
  }, { ids, revision })
}

export async function mountOrderShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 }); await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const initial = ['qa-a', 'qa-b', 'qa-c'].map((id, position) => ({ id, name: position === 1 ? 'QA канал' : `Канал ${position === 0 ? 'А' : 'В'}`, kind: 'TEXT', position, admissionClosed: false }))
    const channels = ref(initial)
    const revision = ref(7)
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    const qa = window as unknown as { __applyOrderTopology?: (ids: string[], revision: number) => void }
    qa.__applyOrderTopology = (ids, rev) => { channels.value = ids.map((id, position) => ({ ...initial.find(channel => channel.id === id)!, position })); revision.value = rev }
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: channels.value }], revision: revision.value, section: 'channels',
            onTopologyChanged: () => { const w = window as unknown as { __channelOrderChanges?: number }; w.__channelOrderChanges = (w.__channelOrderChanges ?? 0) + 1 } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Управление каналами', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Выбрать текстовый канал QA канал', exact: true }).click()
  await expect(orderSelectionOf(page)).toHaveText('QA канал')
}