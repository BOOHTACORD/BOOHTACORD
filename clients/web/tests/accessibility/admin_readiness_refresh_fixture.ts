import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the readiness read leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real
// SettingsWorkspaceHeader and AdminPanel on the readiness section, so the nested .admin-panel
// scroller and the panel clipping ancestors behave as in the product. Only the readiness
// endpoint belongs to this leaf; every spec installs its own route.

const probe = (status = 'ready', reason?: string) => ({
  status, reason, sampled_at: new Date().toISOString(), pending_revocations: 0,
  available_bytes: 1024, total_bytes: 2048, reserved_bytes: 0, protected_bytes: 0, headroom_bytes: 1024,
})

// The degraded body is a successful, useful answer: the SFU probe fails with a bounded reason
// while the rest stays ready. The age offset lets a spec serve a stale first answer that the
// monitor must re-read instead of trusting.
export const readinessBody = (degraded = false, ageMs = 0, now = Date.now()): string => JSON.stringify({
  status: degraded ? 'degraded' : 'ready',
  checked_at: new Date(now - ageMs).toISOString(),
  database: probe(), sfu: degraded ? probe('failed', 'sfu_unavailable') : probe(), storage: probe(),
})

export const readinessReply = (body: string, status = 200) => ({ status, contentType: 'application/json', body })

// The locators match the native control before the migration and the shared control after it, so
// the RED run fails on the contract assertion instead of a locator timeout.
export const readinessRefreshOf = (page: Page): Locator => page.locator('.admin-readiness > button')
export const visibleReadinessLabel = (control: Locator): Locator => control.locator('.action-button__label:not(.action-button__label--hidden)')
export const readinessStatus = (page: Page): Locator => page.locator('.admin-readiness > [role=status]')
export const readinessAlert = (page: Page): Locator => page.locator('.admin-readiness > [role=alert]')
export const readinessProbe = (page: Page, index: number): Locator => page.locator('.readiness-dependencies dd').nth(index)

export async function mountReadinessShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 }); await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: [], revision: 1, section: 'readiness' })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Готовность сервисов', exact: true })).toBeVisible()
}