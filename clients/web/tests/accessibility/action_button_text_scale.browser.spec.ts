import { type Locator, expect, test } from '@playwright/test'
import { createPermissions, mountAdminTopology, mountConfirmation, mountCreateForm, openCreateDialog, selectTextChannel } from './action_button_fixture'

// At two root text scales the shared buttons must grow or wrap their labels without overlap,
// clipped text, clipped focus rings or shrunken hit targets. Geometry is measured on the real
// controls; the ring reach covers the shared 2px focus outline plus its 3px offset.
const MIN_HEIGHT = 36
const RING_REACH = 6

async function assertUnclipped(buttons: Locator[], container: Locator, tag: string): Promise<void> {
  for (const button of buttons) {
    const box = await button.boundingBox()
    expect(box, `${tag} button box`).not.toBeNull()
    expect(box!.height, `${tag} height grows`).toBeGreaterThanOrEqual(MIN_HEIGHT)
    const overflow = await button.evaluate(element => ({
      horizontal: element.scrollWidth - element.clientWidth,
      vertical: element.scrollHeight - element.clientHeight,
    }))
    expect(overflow.horizontal, `${tag} horizontal clipping`).toBeLessThanOrEqual(1)
    expect(overflow.vertical, `${tag} vertical clipping`).toBeLessThanOrEqual(1)
    const containerBox = await container.boundingBox()
    expect(box!.x - RING_REACH, `${tag} focus ring clipped left`).toBeGreaterThanOrEqual(containerBox!.x)
    expect(box!.x + box!.width + RING_REACH, `${tag} focus ring clipped right`).toBeLessThanOrEqual(containerBox!.x + containerBox!.width)
  }
}

for (const width of [393, 1440]) {
  test(`create dialog buttons grow and wrap cleanly at 200% root text on ${width}px`, async ({ page }, testInfo) => {
    // category.create stays off so the global trigger opens the channel dialog directly.
    await mountCreateForm(page, { width, height: 936, scale: 2, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }], permissions: { ...createPermissions, 'category.create': false } })
    const dialog = await openCreateDialog(page, 'channel')
    const submit = dialog.getByRole('button', { name: 'Создать канал', exact: true })
    const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
    await expect(submit).toBeVisible()
    await assertUnclipped([submit, cancel], dialog, `create-${width}`)
    const submitBox = await submit.boundingBox()
    const cancelBox = await cancel.boundingBox()
    const overlap = submitBox!.x < cancelBox!.x + cancelBox!.width && cancelBox!.x < submitBox!.x + submitBox!.width
    expect(overlap, 'buttons do not overlap').toBe(false)
    await page.screenshot({ path: testInfo.outputPath(`create-dialog-200-${width}.png`) })
  })
}

test('the admin destructive form keeps a usable wrapped target at 320px and 200% root text', async ({ page }, testInfo) => {
  await mountAdminTopology(page, { width: 320, height: 640, scale: 2 })
  await selectTextChannel(page)
  const form = page.locator('.admin-topology-danger .admin-topology-form')
  const submit = form.locator('> button[type=submit]')
  await expect(submit).toBeVisible()
  await assertUnclipped([submit], form, 'admin-danger-320')
  // The wrapped target sits below the fold at 320px/200%: scroll it into the capture frame so
  // the screenshot evidence shows the real control, not the empty form region above it.
  await submit.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('admin-danger-200-320.png') })
})

test('the shared confirmation wraps both actions inside the dialog at 320px and 200%', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await mountConfirmation(page)
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  await page.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Архивировать', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  await expect(cancel).toBeFocused()
  await assertUnclipped([cancel, confirm], dialog, 'confirmation-320')
  const confirmBox = await confirm.boundingBox()
  const dialogBox = await dialog.boundingBox()
  expect(confirmBox!.x).toBeGreaterThanOrEqual(dialogBox!.x)
  expect(confirmBox!.x + confirmBox!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width)
  const hit = await confirm.evaluate(async element => {
    const rect = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(rect.x + 5, rect.y + 5))
  })
  expect(hit, 'confirmation hit target is reachable').toBe(true)
  await page.screenshot({ path: testInfo.outputPath('confirmation-200-320.png') })
})