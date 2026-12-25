import { type Locator, type Page, expect } from '@playwright/test'

// The production admin shell shared by the role-policy specs: the real .main > .workspace-main-layout
// > .workspace-main-panel--admin chain with the real SettingsWorkspaceHeader and AdminPanel, so the
// nested .admin-panel scroller, the sticky action bar and the header controls behave as in the product.

const PERMISSIONS = { 'channel.text.create': false, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false, 'category.create': false, 'category.delete': false }
const ALL_ON = Object.fromEntries(Object.keys(PERMISSIONS).map(key => [key, true]))
export const rolePageBody = (saved: boolean) => JSON.stringify({ revision: 7, roles: [
  { role: 'ADMINISTRATOR', display_name: 'Администратор', editable: false, permissions: ALL_ON },
  { role: 'MEMBER', display_name: 'Пользователь', editable: true, permissions: { ...PERMISSIONS, 'channel.text.create': saved } } ] })

export async function mountRoleShell(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1363, height: options.height ?? 936 }); await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'; document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories: [], revision: 1, section: 'roles' })
        ])
      ])
    ]) }).use(createPinia()).mount('#mount')
  }, options.scale ?? 1)
  await expect(page.getByRole('heading', { name: 'Роли и разрешения', exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Создавать текстовые каналы', exact: true })).toBeEnabled()
}

// The first visible text node must resolve to its own button's color and typography: surface rules
// must not repaint labels.
export const labelParity = (control: Locator) => control.evaluate(element => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let label: Element = element
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() && getComputedStyle(node.parentElement!).visibility === 'visible') { label = node.parentElement!; break }
  }
  const button = getComputedStyle(element), text = getComputedStyle(label)
  return { labelColor: text.color, buttonColor: button.color, labelFont: text.fontSize, buttonFont: button.fontSize }
})

// Visible label line boxes and their containment in the control box: a crushed control splits the
// label mid-word, a reflowed control keeps natural word wraps inside its own box.
export const labelMetrics = (control: Locator) => control.evaluate(element => {
  const box = element.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(element)
  const rects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0)
  return { fits: rects.every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1), lines: rects.length }
})