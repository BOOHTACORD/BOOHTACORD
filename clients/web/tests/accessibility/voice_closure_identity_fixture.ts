// Issue #965 U18 B packet-2 follow-up (identity fence): the actual AdminPanel channels surface with
// a reactive props source, so a test can switch the displayed account and its ACL-filtered view on
// the same selected channel while an inspection GET is held, or issue an ordinary topology refresh.
// The mount chain, viewport and panel composition match the accepted phase-panel fixture; only the
// props source is reactive and the account identity stays observable for the fence assertions.

import { type Page } from '@playwright/test'

export const identityTopology = (admissionClosed = true) => ({ revision: 7, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [
    { id: 'voice-a', name: 'Голосовой А', kind: 'VOICE', position: 0, description: 'Описание', admissionClosed },
  ] },
] })

export const mixedTopology = () => ({ revision: 7, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [
    { id: 'voice-a', name: 'Голосовой А', kind: 'VOICE', position: 0, description: 'Описание', admissionClosed: true },
    { id: 'text-b', name: 'QA канал', kind: 'TEXT', position: 1, description: 'Описание', admissionClosed: false },
  ] },
] })

interface IdentityMountState { accountId: string; categories: unknown[]; revision: number }

export async function mountIdentityPanel(page: Page, categories: unknown[] = identityTopology().categories): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(async ({ categories }) => {
    const { createApp, h, createPinia, reactive } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const state = reactive({ accountId: 'qa-admin', categories, revision: 7 })
    Object.assign(window, { __identityMount: state })
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [h('div', { class: 'workspace-main-layout' }, [h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [h(Header, { panel: 'admin', navExpanded: false }), h(AdminPanel, { ...state, section: 'channels' })])])]) }).use(createPinia()).mount('#mount')
  }, { categories })
}

export async function switchAccount(page: Page, accountId: string, categories: unknown[]): Promise<void> {
  await page.evaluate(({ accountId, categories }) => {
    const state = (window as unknown as { __identityMount: IdentityMountState }).__identityMount
    state.accountId = accountId
    state.categories = categories
  }, { accountId, categories })
}

export async function refreshTopology(page: Page, categories: unknown[]): Promise<void> {
  await page.evaluate(({ categories }) => {
    const state = (window as unknown as { __identityMount: IdentityMountState }).__identityMount
    state.categories = categories
  }, { categories })
}