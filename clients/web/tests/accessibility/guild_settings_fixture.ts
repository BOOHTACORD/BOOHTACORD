import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the guild-settings leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the guild section, so the nested .admin-panel scroller, the section tabs and
// the form behave as in the product. Telemetry stays a fixture-only request (it is a distinct
// leaf); the guild-profile refresh after a save is routed here too.

export const guildSettingsBody = (name = 'Тестовая гильдия', revision = 1, welcome: string | null = null) =>
  JSON.stringify({ name, revision, welcome_channel_id: welcome, afk_channel_id: null, afk_timeout_seconds: 0 })

// The guild form's own status/alert and the two shared command controls inside the action row;
// the retry button lives outside .settings-actions and is located by its accessible name.
export const statusOf = (page: Page) => page.locator('.guild-settings [role=status]')
export const alertOf = (page: Page) => page.locator('.guild-settings [role=alert]')
export const saveOf = (page: Page) => page.locator('.settings-actions .action-button--primary')
export const cancelOf = (page: Page) => page.locator('.settings-actions .action-button--secondary')

// The first visible text node must resolve to its own button's color and typography: surface rules
// must not repaint labels (the packet-2 nested-span failure mode).
export const assertLabelParity = async (control: Locator, tag: string): Promise<void> => {
  const p = await control.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let label: Element = element
    for (let node = walker.nextNode(); node; node = walker.nextNode()) { if (node.textContent?.trim() && getComputedStyle(node.parentElement!).visibility === 'visible') { label = node.parentElement!; break } }
    const button = getComputedStyle(element), text = getComputedStyle(label)
    return [text.color, button.color, text.fontSize, button.fontSize, text.fontWeight, button.fontWeight]
  })
  expect([p[0], p[2], p[4]], `${tag} visible label paints as its own button`).toEqual([p[1], p[3], p[5]])
}

export async function mountGuildShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1363, height: options.height ?? 936 }); await page.goto('/')
  await page.route('**/api/v1/admin/telemetry**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ installation_id: 'qa-install', mode: 'local_only', registered: false, state: 'disabled', last_accepted_at: null }) }))
  await page.route('**/api/v1/guild-profile**', route => route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody() }))
  await page.evaluate(async scale => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const categories = [{ id: 'cat-a', name: 'Общее', position: 0, channels: [
      { id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false },
      { id: 'voice-1', name: 'Голос', kind: 'VOICE', position: 1, admissionClosed: false } ] }]
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories, revision: 1, section: 'guild' })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Гильдия', exact: true })).toBeVisible()
  await expect(page.getByLabel('Название гильдии', { exact: true })).toBeVisible()
}