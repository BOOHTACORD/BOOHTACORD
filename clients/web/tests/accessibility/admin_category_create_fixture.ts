import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the category-create and category-rename leaf specs: the real .main >
// .workspace-main-layout > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader
// and AdminPanel on the channels section, so AdminPanel -> AdminTopologyControls ->
// AdminCategoryControls and the nested .admin-panel scroller behave as in the product. A topology
// change appends the fixture-created category and bumps the revision, like the real workspace
// refetch after @changed; the created category identity is fixed so both sides agree. With readback
// the parent instead simulates the post-conflict refetch: the first @changed returns the other
// administrator's server-side name at the bumped revision and every later @changed returns the
// renamed category, so the rename specs prove draft retention and the fresh expected_revision.

export const createdCategoryBody = JSON.stringify({ id: 'category-2', name: 'Созданный раздел', position: 2, revision: 2 })
export const renamedCategoryName = 'Переименованный раздел'
export const serverMovedName = 'Серверное название'

export const createFormOf = (page: Page): Locator => page.locator('.admin-category-controls > form:first-of-type')
export const createSubmitOf = (page: Page): Locator => page.locator('.admin-category-controls > form:first-of-type .action-button--primary')
export const nameInputOf = (page: Page): Locator => page.locator('input[name="category-name"]')
export const renameFormOf = (page: Page): Locator => page.locator('.admin-category-controls form.admin-topology-form--rename')
export const renameSubmitOf = (page: Page): Locator => page.locator('.admin-category-controls form.admin-topology-form--rename .action-button--primary')
export const renameInputOf = (page: Page): Locator => page.locator('input[name="rename-category"]')
export const statusOf = (page: Page): Locator => page.locator('.admin-category-controls .admin-topology-status')
export const errorOf = (page: Page): Locator => page.locator('.admin-category-controls .admin-topology-error')

export async function mountCategoryShell(page: Page, options: { width?: number; height?: number; scale?: number; revision?: number; readback?: boolean } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1363, height: options.height ?? 936 }); await page.goto('/')
  await page.evaluate(async ({ scale, baseRevision, readback }) => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const categories = ref([
      { id: 'cat-a', name: 'Общее', position: 0, channels: [
        { id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false },
        { id: 'voice-1', name: 'Голос', kind: 'VOICE', position: 1, admissionClosed: false } ] },
      { id: 'cat-b', name: 'Игры', position: 1, channels: [] }])
    const revision = ref(baseRevision)
    const created = { id: 'category-2', name: 'Созданный раздел', position: 2, channels: [] }
    let changes = 0
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: categories.value, revision: revision.value, section: 'channels',
            onTopologyChanged: () => {
              if (readback) {
                changes += 1
                categories.value = categories.value.map(item => item.id === 'cat-a' ? { ...item, name: changes === 1 ? 'Серверное название' : 'Переименованный раздел' } : item)
                revision.value = baseRevision + changes
              } else { categories.value = [...categories.value, { ...created }]; revision.value = 2 }
            } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, { scale: options.scale ?? 1, baseRevision: options.revision ?? 1, readback: options.readback ?? false })
  await expect(page.getByRole('heading', { name: 'Управление каналами', exact: true })).toBeVisible()
  await expect(page.locator('input[name="category-name"]')).toBeVisible()
}