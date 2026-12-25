import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the channel-create leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the channels section, so AdminPanel -> AdminTopologyControls ->
// AdminChannelCreate under the selected category behave as in the product. A topology change only
// bumps a window counter — like the real workspace refetch after @changed without a server
// topology — so the specs can prove the unchanged changed event, and the created channel identity
// is fixed so both sides agree.

export const createdChannelBody = JSON.stringify({ id: 'channel-9', category_id: 'cat-a', name: 'Новый канал', kind: 'TEXT', position: 2, revision: 2 })

const channelForm = '.admin-topology-inspector form.admin-topology-form--channel'
export const channelFormOf = (page: Page): Locator => page.locator(channelForm)
export const channelSubmitOf = (page: Page): Locator => page.locator(`${channelForm} .action-button--primary`)
export const channelNameOf = (page: Page): Locator => page.locator('input[name="channel-name"]')
export const channelKindOf = (page: Page): Locator => page.locator('select[name="channel-kind"]')
export const channelStatusOf = (page: Page): Locator => page.locator(`${channelForm} .admin-topology-status`)
export const channelErrorOf = (page: Page): Locator => page.locator(`${channelForm} .admin-topology-error`)

export const topologyChangesOf = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __channelCreateChanges?: number }).__channelCreateChanges ?? 0)

export async function mountChannelShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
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
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: categories.value, revision: 1, section: 'channels',
            onTopologyChanged: () => { const qa = window as unknown as { __channelCreateChanges?: number }; qa.__channelCreateChanges = (qa.__channelCreateChanges ?? 0) + 1 } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Управление каналами', exact: true })).toBeVisible()
  await expect(page.locator('input[name="channel-name"]')).toBeVisible()
}