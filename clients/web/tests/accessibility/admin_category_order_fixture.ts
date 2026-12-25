import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell for the category-order leaf specs: three empty categories A/B/C at
// revision 7 with the middle one selected through the real tree, so both directions are admissible.
// The topologyChanged simulation mirrors the post-command refetch the real workspace performs: the
// first change returns the untouched list at the bumped revision (the 409 readback), later changes
// return the swapped B/A/C order, so the specs prove the fresh expected_revision, the truthful
// sibling states and the final boundary (B at the top: up disabled, down enabled).

export const orderGroupOf = (page: Page): Locator => page.locator('.admin-category-order')
export const orderUpOf = (page: Page): Locator => orderGroupOf(page).getByRole('button', { name: 'Переместить раздел «B» выше', exact: true })
export const orderDownOf = (page: Page): Locator => orderGroupOf(page).getByRole('button', { name: 'Переместить раздел «B» ниже', exact: true })
export const deleteButtonOf = (page: Page): Locator => page.locator('.admin-category-controls').getByRole('button', { name: 'Удалить пустой раздел', exact: true })

export async function mountCategoryOrderShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const initial = ['A', 'B', 'C'].map((name, position) => ({ id: `qa-${name.toLowerCase()}`, name, position, channels: [] }))
    const categories = ref(initial)
    const revision = ref(7)
    let changes = 0
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: categories.value, revision: revision.value, section: 'channels',
            onTopologyChanged: () => {
              changes += 1
              categories.value = changes === 1 ? initial : [initial[1], initial[0], initial[2]].map((item, position) => ({ ...item, position }))
              revision.value = 7 + changes
            } })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.locator('.admin-category-controls')).toBeVisible()
  await page.locator('.admin-topology-tree__category-button').filter({ hasText: 'B' }).click()
  await expect(page.locator('.admin-topology-inspector > header > h3')).toHaveText('B')
}