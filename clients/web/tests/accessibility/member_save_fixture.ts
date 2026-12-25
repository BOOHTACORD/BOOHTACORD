import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the members save leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real
// SettingsWorkspaceHeader and AdminPanel on the members section, so the nested .admin-panel
// scroller, the section tabs, the desktop action menus and the mobile cards behave as in the
// product. Only the accounts endpoint belongs to this leaf; every spec installs its own route.

export interface FixtureAccount {
  account_id: string; login: string; display_name: string
  role: 'MEMBER' | 'ADMINISTRATOR'; blocked: boolean; created_at: string; updated_at: string
}

export const memberAccount = (overrides: Partial<FixtureAccount> = {}): FixtureAccount => ({
  account_id: '11111111-1111-4111-8111-111111111111', login: 'member', display_name: 'Участник',
  role: 'MEMBER', blocked: false, created_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-01T12:00:00Z',
  ...overrides,
})

export const accountsBody = (accounts: FixtureAccount[]): string => JSON.stringify({ accounts })

export const desktopMenuSave = (page: Page): Locator => page.locator('.admin-account-actions-menu .action-button--primary')
export const mobileCardSave = (page: Page): Locator => page.locator('.admin-mobile-actions .action-button--primary')
// The reset control renders through the shared secondary ActionButton; the direct-child selector
// still skips the nested VoiceTimeoutControl toggle, which is not a direct child of the menu.
export const desktopMenuReset = (page: Page): Locator => page.locator('.admin-account-actions-menu > button.action-button--secondary')
export const mobileCardReset = (page: Page): Locator => page.locator('.admin-mobile-actions > button.action-button--secondary')
export const visibleSaveLabel = (save: Locator): Locator => save.locator('.action-button__label:not(.action-button__label--hidden)')

export async function openDesktopMenu(page: Page): Promise<void> {
  await page.locator('.admin-account-actions > button').first().click()
  await expect(page.locator('.admin-account-actions-menu')).toBeVisible()
}

export async function openMobileCard(page: Page, index = 0): Promise<void> {
  const card = page.locator('.admin-mobile-card').nth(index)
  if (!(await card.evaluate(element => (element as HTMLDetailsElement).open))) await card.locator('summary').click()
  await expect(card.locator('.admin-mobile-actions')).toBeVisible()
}

export async function mountMemberShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1363, height: options.height ?? 936 }); await page.goto('/')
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
          h(AdminPanel, { accountId: 'qa-admin', categories, revision: 1, section: 'members' })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: /Участники/ })).toBeVisible()
  await expect(page.locator('.admin-table tbody tr').first()).toBeAttached()
}