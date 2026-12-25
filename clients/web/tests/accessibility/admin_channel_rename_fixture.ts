import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the channel-rename leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the channels section, selecting the real tree channel so AdminPanel ->
// AdminTopologyControls -> AdminChannelRename behave as in the product. A topology change only
// bumps a window counter — like the real workspace refetch after @changed without a server
// topology — and applyServerTopology delivers the refetch result (server name + fresh revision),
// so the specs prove the unchanged changed event and the 409 review readback. The fixture base
// revision is 7; the rename PATCH route is installed by each spec.

export const patchedChannel = (name: string, revision: number) => JSON.stringify({ id: 'text-1', name, revision })

// The move sibling shares the rename form class as a direct inspector child; the name input
// disambiguates the actual rename form.
const renameForm = '.admin-topology-inspector > form.admin-topology-form--rename'
export const renameFormOf = (page: Page): Locator => page.locator(renameForm, { has: page.locator('input[name="channel-new-name"]') })
export const renameSubmitOf = (page: Page): Locator => renameFormOf(page).locator('button[type="submit"]')
export const renameInputOf = (page: Page): Locator => page.locator('input[name="channel-new-name"]')
export const renameStatusOf = (page: Page): Locator => renameFormOf(page).locator('.admin-topology-status')
export const renameErrorOf = (page: Page): Locator => renameFormOf(page).locator('.admin-topology-error')
export const conflictReviewOf = (page: Page): Locator => renameFormOf(page).locator('.admin-conflict-review')

export const topologyChangesOf = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __channelRenameChanges?: number }).__channelRenameChanges ?? 0)

export async function applyServerTopology(page: Page, channels: Array<Record<string, unknown>>, revision: number): Promise<void> {
  await page.evaluate(({ channels, revision }) => {
    const qa = window as unknown as { __applyRenameTopology?: (channels: unknown[], revision: number) => void }
    qa.__applyRenameTopology?.(channels, revision)
  }, { channels, revision })
}

export async function mountRenameShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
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
    const qa = window as unknown as { __applyRenameTopology?: (channels: unknown[], revision: number) => void }
    qa.__applyRenameTopology = (channels, next) => { categories.value = [{ id: 'cat-a', name: 'Общее', position: 0, channels }]; revision.value = next }
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: categories.value, revision: revision.value, section: 'channels',
            onTopologyChanged: () => { const w = window as unknown as { __channelRenameChanges?: number }; w.__channelRenameChanges = (w.__channelRenameChanges ?? 0) + 1 } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Управление каналами', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Выбрать текстовый канал Чат', exact: true }).click()
  await expect(page.locator('input[name="channel-new-name"]')).toBeVisible()
}