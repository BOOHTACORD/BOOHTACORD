import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell on the audit section: the real .main > .workspace-main-layout >
// .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader and AdminPanel, so the
// nested .admin-panel scroller and the panel clipping ancestors behave as in the product. Only the
// audit endpoint belongs to this leaf; every spec installs its own route.

export interface FixtureAuditEvent {
  id: string; event_type: string; created_at: string
  actor_user_id?: string; actor_display_name?: string
}

export const auditEvent = (overrides: Partial<FixtureAuditEvent> = {}): FixtureAuditEvent => ({
  id: 'audit-1', event_type: 'CHANNEL_RENAMED', created_at: '2026-10-04T10:00:00Z', ...overrides,
})

export const auditBody = (events: FixtureAuditEvent[], next_cursor?: string): string =>
  JSON.stringify({ events, ...(next_cursor ? { next_cursor } : {}) })

// The locators match the native controls before the migration and the shared controls after it,
// so the RED run fails on the contract assertion instead of a locator timeout.
export const auditRefreshOf = (page: Page): Locator => page.locator('.admin-audit .admin-section-heading button')
export const auditMoreOf = (page: Page): Locator => page.locator('.admin-audit .admin-more')
export const visibleAuditLabel = (control: Locator): Locator => control.locator('.action-button__label:not(.action-button__label--hidden)')

export async function mountAuditShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 }); await page.goto('/')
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
          h(AdminPanel, { accountId: 'qa-admin', categories, revision: 1, section: 'audit' })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Аудит', exact: true })).toBeVisible()
}