import { expect, test } from '@playwright/test'
import { createPermissions, mountConfirmation, mountCreateForm, openCreateDialog, tabTo } from './action_button_fixture'
import { assertRingFullyVisible } from './edge_contract_fixture'

// The shared focus outline reaches 2px plus its offset past the control box. The whole ring
// must stay inside the real viewport and inside every clipping ancestor: the create sheet
// clips with overflow:hidden and is bottom-anchored at narrow widths, where the footer
// actions sit closest to the clip edge. Measured on keyboard focus at root text 200% on the
// actual ring rectangle, not on the label rectangle.

for (const [width, height, tag] of [[393, 852, '393x852'], [320, 640, '320x640'], [768, 1024, '768x1024'], [1363, 936, 'desktop']] as const) {
  test(`the create dialog submit focus ring stays whole at ${tag} root text 200%`, async ({ page }, testInfo) => {
    // category.create stays off so the global trigger opens the channel dialog directly.
    await mountCreateForm(page, { width, height, scale: 2, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }], permissions: { ...createPermissions, 'category.create': false } })
    const dialog = await openCreateDialog(page, 'channel')
    const submit = dialog.getByRole('button', { name: 'Создать канал', exact: true })
    await expect(submit).toBeVisible()
    await tabTo(page, submit, `ring-${tag}`)
    await assertRingFullyVisible(submit, `create-${tag}`)
    await page.screenshot({ path: testInfo.outputPath(`create-ring-${tag}.png`) })
  })
}

test('the shared confirmation destructive focus ring stays whole at 320x640 root text 200%', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await mountConfirmation(page)
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  await page.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Архивировать', exact: true })
  // The dialog contract test proves Shift+Tab walks cancel -> confirm under the modal trap.
  await page.keyboard.press('Shift+Tab')
  await expect(confirm).toBeFocused()
  await assertRingFullyVisible(confirm, 'confirmation-320x640')
  await page.screenshot({ path: testInfo.outputPath('confirmation-ring-320x640.png') })
})