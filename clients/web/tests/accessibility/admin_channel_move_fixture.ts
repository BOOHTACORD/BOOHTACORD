import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the channel-move leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the channels section, selecting the real tree channel so AdminPanel ->
// AdminTopologyControls -> AdminChannelMove behave as in the product. A topology change only
// bumps a window counter — like the real workspace refetch after @changed without a server
// topology — and applyServerTopology delivers the refetch result (the moved channel in its target
// category + a fresh revision), so the specs prove the unchanged changed event and the 409
// readback. The fixture base revision is 7; the move PATCH route is installed by each spec.

export const patchedMove = (categoryId: string, revision: number) => JSON.stringify({ id: 'text-1', category_id: categoryId, position: 0, revision })

// The rename sibling shares the form class as a direct inspector child; the destination select
// disambiguates the actual move form.
const moveForm = '.admin-topology-inspector > form.admin-topology-form--rename'
export const moveFormOf = (page: Page): Locator => page.locator(moveForm, { has: page.locator('select[name="target-category"]') })
export const moveSubmitOf = (page: Page): Locator => moveFormOf(page).locator('.action-button--primary')
export const moveTargetOf = (page: Page): Locator => page.locator('select[name="target-category"]')
export const moveStatusOf = (page: Page): Locator => moveFormOf(page).locator('.admin-topology-status')
export const moveErrorOf = (page: Page): Locator => moveFormOf(page).locator('.admin-topology-error')

export const topologyChangesOf = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __channelMoveChanges?: number }).__channelMoveChanges ?? 0)

export async function applyServerTopology(page: Page, categories: Array<Record<string, unknown>>, revision: number): Promise<void> {
  await page.evaluate(({ categories, revision }) => {
    const qa = window as unknown as { __applyMoveTopology?: (categories: unknown[], revision: number) => void }
    qa.__applyMoveTopology?.(categories, revision)
  }, { categories, revision })
}

export async function mountMoveShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 }); await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const categories = ref([
      { id: 'cat-a', name: 'Общее', position: 0, channels: [
        { id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false },
        { id: 'voice-1', name: 'Голос', kind: 'VOICE', position: 1, admissionClosed: false } ] },
      { id: 'cat-b', name: 'Игры', position: 1, channels: [] }])
    const revision = ref(7)
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    const qa = window as unknown as { __applyMoveTopology?: (categories: unknown[], revision: number) => void }
    qa.__applyMoveTopology = (next, rev) => { categories.value = next; revision.value = rev }
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: categories.value, revision: revision.value, section: 'channels',
            onTopologyChanged: () => { const w = window as unknown as { __channelMoveChanges?: number }; w.__channelMoveChanges = (w.__channelMoveChanges ?? 0) + 1 } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Управление каналами', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Выбрать текстовый канал Чат', exact: true }).click()
  await expect(page.locator('select[name="target-category"]')).toBeVisible()
}