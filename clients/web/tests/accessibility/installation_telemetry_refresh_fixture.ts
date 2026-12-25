import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the installation-telemetry read leaf specs: the real
// .main > .workspace-main-layout > .workspace-main-panel--admin chain with the real
// SettingsWorkspaceHeader and AdminPanel on the guild section, so the telemetry section sits
// exactly where the product renders it under the guild form and the nested .admin-panel scroller
// with its clipping ancestors behaves as in the product. The section ref stays live so a spec can
// exercise the real KeepAlive deactivation/reactivation path. Only the guild-settings, the
// switch-away media and the telemetry endpoints are stubbed here; every spec installs its own
// telemetry route before mounting.

export const telemetryBody = (mode: 'local_only' | 'central' = 'local_only', state = mode === 'central' ? 'never_connected' : 'disabled'): string =>
  JSON.stringify({ installation_id: '11111111-1111-4111-8111-111111111111', mode, state, registered: mode === 'central', last_accepted_at: null, queued: 0, dropped: 0 })

export const telemetryReply = (body: string, status = 200) => ({ status, contentType: 'application/json', body })

const guildBody = (): string => JSON.stringify({ name: 'Тестовая гильдия', revision: 1, welcome_channel_id: null, afk_channel_id: null, afk_timeout_seconds: 0 })

// The locators match the native control before the migration and the shared control after it, so
// the RED run fails on the contract assertion instead of a locator timeout. The refresh is always
// the section's last direct button: the consented central state adds the native «Выключить
// отправку» button beside it, so the generic child selector alone would go ambiguous there.
export const telemetryRefreshOf = (page: Page): Locator => page.locator('.installation-telemetry > button').last()
export const visibleTelemetryLabel = (control: Locator): Locator => control.locator('.action-button__label:not(.action-button__label--hidden)')
export const telemetryAlert = (page: Page): Locator => page.locator('.installation-telemetry [role=alert]')
export const telemetryMode = (page: Page): Locator => page.locator('.installation-telemetry dd').nth(1)
export const telemetryEndpoint = (page: Page): Locator => page.getByLabel('HTTPS-адрес центра')
export const adminTab = (page: Page, name: string): Locator => page.getByRole('navigation', { name: 'Разделы администрирования' }).getByRole('button', { name, exact: true })

export async function mountTelemetryShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 }); await page.goto('/')
  await page.route('**/api/v1/admin/guild-settings**', route => route.fulfill({ status: 200, contentType: 'application/json', body: guildBody() }))
  await page.route('**/api/v1/admin/screen-metrics**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ samples: [] }) }))
  await page.evaluate(async scale => {
    const { createApp, h, createPinia, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    const section = ref<string>('guild')
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: [], revision: 1, section: section.value, 'onUpdate:section': (next: string) => { section.value = next } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Диагностика установки', exact: true })).toBeVisible()
}