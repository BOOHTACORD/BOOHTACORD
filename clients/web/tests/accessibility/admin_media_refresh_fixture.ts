import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the media read leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real
// SettingsWorkspaceHeader and AdminPanel on the media section, so the nested .admin-panel
// scroller and the panel clipping ancestors behave as in the product. Only the screen-metrics
// endpoint belongs to this leaf; every spec installs its own route.

export interface FixtureMediaSample {
  sampled_at_utc: string
  report: Record<string, unknown>
}

export const mediaSample = (report: Record<string, unknown> = {}, sampled_at_utc = new Date().toISOString()): FixtureMediaSample => ({
  sampled_at_utc,
  report: { platform: 'desktop_web', direction: 'receiver', state: 'playing', frame_width: 1280, frame_height: 720, presented_fps: 30, ...report },
})

export const mediaBody = (samples: FixtureMediaSample[]): string => JSON.stringify({ samples })

export const mediaReply = (body: string, status = 200) => ({ status, contentType: 'application/json', body })

// The locators match the native control before the migration and the shared control after it, so
// the RED run fails on the contract assertion instead of a locator timeout.
export const mediaRefreshOf = (page: Page): Locator => page.locator('.admin-media-diagnostics .admin-section-heading > button')
export const visibleMediaLabel = (control: Locator): Locator => control.locator('.action-button__label:not(.action-button__label--hidden)')
export const mediaStatus = (page: Page): Locator => page.locator('.admin-media-freshness')
export const mediaAlert = (page: Page): Locator => page.locator('.admin-media-diagnostics [role=alert]')

export async function mountMediaShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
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
          h(AdminPanel, { accountId: 'qa-admin', categories: [], revision: 1, section: 'media' })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Показатели трансляций', exact: true })).toBeVisible()
}