import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the category-delete leaf specs: two categories at revision 7
// with the empty one selected first through the real tree — 'Пустой раздел' (empty, the delete
// target) and 'Другой раздел' (non-empty, the eligibility and the stale-switch target). The
// topologyChanged simulation mirrors the post-command refetch the real workspace performs: the
// first change returns the untouched list at the bumped revision (the readback the 503 retry
// provokes), later changes return the list without the deleted category, so the lifecycle proves
// the confirmed expected_revision and the final selection. The account handle lets the stale case
// switch the administrator while the confirmation is pending.

export const deleteButtonOf = (page: Page): Locator => page.locator('.admin-category-controls > button').filter({ hasText: /Удалить пустой раздел|Удаляем/ })
export const confirmDialogOf = (page: Page): Locator => page.getByRole('dialog', { name: 'Удалить раздел' })
export const confirmButtonOf = (page: Page): Locator => confirmDialogOf(page).getByRole('button', { name: 'Удалить раздел', exact: true })
export const cancelButtonOf = (page: Page): Locator => confirmDialogOf(page).getByRole('button', { name: 'Отмена', exact: true })
export const treeCategoryButtonOf = (page: Page, name: string): Locator => page.locator('.admin-topology-tree__category-button').filter({ hasText: name })
export const inspectorHeadingOf = (page: Page): Locator => page.locator('.admin-topology-inspector > header > h3')

export async function mountCategoryDeleteShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const initial = [
      { id: 'qa-empty', name: 'Пустой раздел', position: 0, channels: [] },
      { id: 'qa-other', name: 'Другой раздел', position: 1, channels: [{ id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false }] }]
    const categories = ref(initial)
    const revision = ref(7)
    const accountId = ref('qa-admin')
    let changes = 0
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    const qa = window as unknown as { __qaDeleteAccount: { change: () => void } }
    qa.__qaDeleteAccount = { change: () => { accountId.value = 'qa-admin-2' } }
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: accountId.value, categories: categories.value, revision: revision.value, section: 'channels',
            onTopologyChanged: () => {
              changes += 1
              categories.value = changes === 1 ? [...initial] : initial.filter(item => item.id !== 'qa-empty')
              revision.value = changes === 1 ? 7 : 8
            } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.locator('.admin-category-controls')).toBeVisible()
  await expect(inspectorHeadingOf(page)).toHaveText('Пустой раздел')
}