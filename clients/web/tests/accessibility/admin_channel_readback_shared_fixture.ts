import { type Locator, type Page, expect } from '@playwright/test'

// The cross-owner explicit topology readback family on the real AdminPanel: the channel inspector
// renders the rename, move and order owners side by side over one selected TEXT channel, the
// actual useTopologyStore loading flows as topologyRefreshing and the real @topology-changed ->
// store.refresh() route is the single GET family, so same-task cross-owner duplicates, the store
// tail read and the focus handoff behave exactly as in the product. The counter mode (store:
// false) mirrors the single-owner fixtures: a window counter stands in for the workspace refetch
// and no loading prop exists, proving the standalone admission fallback. The base revision is 7
// with three TEXT channels in one category (the middle one selected through the real tree, so both
// order directions are admissible) and an empty second category as the move target.

const channelNames: Record<string, string> = { 'text-a': 'Канал А', 'text-b': 'QA канал', 'text-c': 'Канал В' }

export const initialTopology = () => ({ revision: 7, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [
    { id: 'text-a', name: 'Канал А', kind: 'TEXT', position: 0, description: 'Описание', admissionClosed: false },
    { id: 'text-b', name: 'QA канал', kind: 'TEXT', position: 1, description: 'Описание', admissionClosed: false },
    { id: 'text-c', name: 'Канал В', kind: 'TEXT', position: 2, description: 'Описание', admissionClosed: false } ] },
  { id: 'cat-b', name: 'Игры', position: 1, channels: [] },
] })

export const serverTopology = (revision: number, ids = ['text-a', 'text-b', 'text-c']) => ({ revision, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: ids.map((id, position) => ({ id, name: channelNames[id], kind: 'TEXT', position, admission_closed: false, unread_count: 0, mention_count: 0 })) },
  { id: 'cat-b', name: 'Игры', position: 1, channels: [] },
] })

export const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

const renameForm = '.admin-topology-inspector > form.admin-topology-form--rename'
export const renameFormOf = (page: Page): Locator => page.locator(renameForm, { has: page.locator('input[name="channel-new-name"]') })
export const renameRetryOf = (page: Page): Locator => renameFormOf(page).locator(':scope > button[type="button"]')
export const renameSubmitOf = (page: Page): Locator => renameFormOf(page).locator('button[type="submit"]')
export const renameInputOf = (page: Page): Locator => page.locator('input[name="channel-new-name"]')

export const moveFormOf = (page: Page): Locator => page.locator(renameForm, { has: page.locator('select[name="target-category"]') })
export const moveRetryOf = (page: Page): Locator => moveFormOf(page).locator(':scope > button[type="button"]')
export const moveSubmitOf = (page: Page): Locator => moveFormOf(page).locator('.action-button--primary')
export const moveTargetOf = (page: Page): Locator => page.locator('select[name="target-category"]')

export const orderRootOf = (page: Page): Locator => page.locator('.admin-channel-order')
export const orderRetryOf = (page: Page): Locator => orderRootOf(page).locator(':scope > button[type="button"]')
export const orderComparisonOf = (page: Page): Locator => orderRootOf(page).getByRole('region', { name: 'Сравнение конфликтующих изменений' })
export const orderComparisonRefreshOf = (page: Page): Locator => orderComparisonOf(page).locator('button').filter({ hasText: /Обновить сравнение|Обновляем/ })
export const orderUpOf = (page: Page): Locator => orderRootOf(page).getByRole('button', { name: 'Переместить канал «QA канал» выше', exact: true })

export const readbackChangesOf = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __readbackSharedChanges?: number }).__readbackSharedChanges ?? 0)

export const busyStateOf = (control: Locator) => control.evaluate(element => ({ disabled: (element as HTMLButtonElement).disabled, busy: element.getAttribute('aria-busy') }))
export const visibleLabelOf = (control: Locator) => control.evaluate(element => [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible').map(span => span.textContent).join(''))

export async function mountReadbackSharedShell(page: Page, options: { width?: number; height?: number; scale?: number; store?: boolean } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async ({ scale, store, initial }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    const shell = (panel: Parameters<typeof h>[1]) => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [h(Header, { panel: 'admin', navExpanded: false }), panel])
      ])
    ])
    if (store) {
      const { useTopologyStore } = await import('/src/channel/topology_store.ts')
      const pinia = createPinia(), topologyStore = useTopologyStore(pinia)
      topologyStore.topology = initial
      createApp({ render: () => shell(h(AdminPanel, { accountId: 'qa-admin', categories: topologyStore.topology?.categories ?? [], revision: topologyStore.topology?.revision ?? 0, section: 'channels', topologyRefreshing: topologyStore.loading, onTopologyChanged: () => { void topologyStore.refresh() } })) }).use(pinia).mount('#mount')
    } else {
      createApp({ render: () => shell(h(AdminPanel, { accountId: 'qa-admin', categories: initial.categories, revision: initial.revision, section: 'channels',
        onTopologyChanged: () => { const w = window as unknown as { __readbackSharedChanges?: number }; w.__readbackSharedChanges = (w.__readbackSharedChanges ?? 0) + 1 } })) }).use(createPinia()).mount('#mount')
    }
  }, { scale: options.scale ?? 1, store: options.store ?? true, initial: initialTopology() })
  const channel = page.getByRole('button', { name: 'Выбрать текстовый канал QA канал', exact: true })
  await expect(channel).toBeVisible()
  await channel.click()
  await expect(page.locator('input[name="channel-new-name"]')).toBeVisible()
}
