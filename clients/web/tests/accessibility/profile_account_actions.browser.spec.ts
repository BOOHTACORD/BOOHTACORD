import { type Locator, type Page, expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'

// The account leaf owns the real logout trigger and both draft-cancel controls on the shared
// ActionButton: secondary paint, the busyLabel grid swap keeps one bounding box in both
// dimensions, one logout per confirmation, drafts survive a cancel, the ring stays whole at 200%.

async function mountProfile(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  const { width = 1363, height = 936, scale = 1 } = options
  await page.setViewportSize({ width, height })
  await page.route('**/api/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.goto('/')
  await page.evaluate(async scale => {
    const [{ createApp, h, ref }, { default: Component }] = await Promise.all([
      import('/node_modules/.vite/deps/vue.js'),
      import('/src/identity/ProfileSettings.vue'),
    ]) as any
    const qa = window as unknown as { logoutCount: number; logoutBusy: { value: boolean } }
    qa.logoutCount = 0
    qa.logoutBusy = ref(false)
    const profile = ref({ account_id: 'self', login: 'member', display_name: 'Участник', role: 'MEMBER' })
    // Production wrapper reproduced: .main backdrop + workspace-main-panel--profile (v2 padding, scrolling shell, composited boundary).
    document.body.innerHTML = '<div class="main" style="height: 100vh"><div class="workspace-main-panel workspace-main-panel--profile" id="mount"></div></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h(Component, {
      profile: profile.value, loading: false, loadError: null, logoutBusy: qa.logoutBusy.value,
      onLogout: () => { qa.logoutCount += 1; qa.logoutBusy.value = true },
    }) }).mount('#mount')
  }, scale)
}

async function openSecurityLogout(page: Page): Promise<Locator> {
  await page.getByRole('tab', { name: 'Безопасность' }).click()
  return page.locator('.profile-logout .action-button--secondary')
}

test('the logout trigger and both draft cancels render the shared action button', async ({ page }) => {
  await mountProfile(page)
  const logout = await openSecurityLogout(page)
  await expect(logout).toHaveCount(1)
  await expect(page.locator('.profile-logout button.profile-secondary-button')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Профиль' }).click()
  await expect(page.locator('.profile-savebar .action-button--secondary')).toHaveCount(1)
  await page.getByRole('tab', { name: 'Безопасность' }).click()
  await expect(page.locator('.profile-savebar .action-button--secondary')).toHaveCount(1)
})

test('dialog cancels keep the drafts while the direct cancels discard only their own', async ({ page }) => {
  await mountProfile(page)
  await page.getByRole('textbox', { name: 'Отображаемое имя' }).fill('Несохранённое имя')
  const logout = await openSecurityLogout(page)
  await page.getByRole('textbox', { name: 'Текущий пароль' }).fill('старый-пароль-12345')
  await logout.click()
  const discard = page.getByRole('dialog', { name: 'Несохранённые изменения' })
  await expect(discard).toBeVisible()
  await discard.getByRole('button', { name: 'Отмена' }).click()
  await expect(logout).toBeFocused()
  await logout.click()
  await discard.getByRole('button', { name: 'Выйти без сохранения' }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите выход из аккаунта' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  expect(await page.evaluate(() => (window as unknown as { logoutCount: number }).logoutCount)).toBe(0)
  await page.getByRole('tab', { name: 'Профиль' }).click()
  await expect(page.getByRole('textbox', { name: 'Отображаемое имя' })).toHaveValue('Несохранённое имя')
  await page.getByRole('tab', { name: 'Безопасность' }).click()
  await expect(page.getByRole('textbox', { name: 'Текущий пароль' })).toHaveValue('старый-пароль-12345')
  await page.locator('.profile-savebar .action-button--secondary').click()
  await expect(page.getByRole('textbox', { name: 'Новый пароль' })).toHaveValue('')
  await page.getByRole('tab', { name: 'Профиль' }).click()
  await page.locator('.profile-savebar .action-button--secondary').click()
  await expect(page.getByRole('textbox', { name: 'Отображаемое имя' })).toHaveValue('Участник')
})

for (const [width, height, scale, tag] of [[1363, 936, 1, 'desktop'], [393, 852, 2, '393x852-200']] as const) {
  test(`the logout trigger keeps one bounding box across the busy swap at ${tag}`, async ({ page }) => {
    await mountProfile(page, { width, height, scale })
    const logout = await openSecurityLogout(page)
    await logout.scrollIntoViewIfNeeded()
    const idleBox = await logout.boundingBox()
    await logout.click()
    const dialog = page.getByRole('dialog', { name: 'Подтвердите выход из аккаунта' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Выйти', exact: true }).click()
    const busy = page.getByRole('button', { name: 'Выходим…', exact: true })
    await expect(busy).toHaveAttribute('aria-busy', 'true')
    await expect(busy).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Выйти из аккаунта', exact: true })).toHaveCount(0)
    await busy.scrollIntoViewIfNeeded()
    const busyBox = await busy.boundingBox()
    expect(Math.abs(busyBox!.width - idleBox!.width), `${tag} busy width stays stable`).toBeLessThanOrEqual(1)
    expect(Math.abs(busyBox!.height - idleBox!.height), `${tag} busy height stays stable`).toBeLessThanOrEqual(1)
    await busy.dispatchEvent('click')
    expect(await page.evaluate(() => (window as unknown as { logoutCount: number }).logoutCount), `${tag} no duplicate emission while busy`).toBe(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.evaluate(() => { (window as unknown as { logoutBusy: { value: boolean } }).logoutBusy.value = false })
    await expect(page.getByRole('button', { name: 'Выйти из аккаунта', exact: true })).toBeEnabled()
  })
}

test('the migrated account controls keep qualifying boundaries in every active state', async ({ page }) => {
  await mountProfile(page)
  const logout = await openSecurityLogout(page)
  await page.getByRole('textbox', { name: 'Текущий пароль' }).fill('старый-пароль-12345')
  await assertEdgeContract(logout, page, 'profile-logout')
  await assertEdgeContract(page.locator('.profile-savebar .action-button--secondary'), page, 'profile-cancel')
})

test('the logout focus ring stays whole inside the scrolling shell at 393x852 root text 200%', async ({ page }, testInfo) => {
  await mountProfile(page, { width: 393, height: 852, scale: 2 })
  const logout = await openSecurityLogout(page)
  const overflow = await page.locator('.profile-settings').evaluate(el => el.scrollWidth - el.clientWidth)
  expect(overflow, 'no horizontal overflow at root text 200%').toBeLessThanOrEqual(1)
  await tabTo(page, logout, 'profile-logout-ring')
  await assertRingFullyVisible(logout, 'profile-ring-393x852-200')
  await page.screenshot({ path: testInfo.outputPath('profile-ring-393x852-200.png') })
})